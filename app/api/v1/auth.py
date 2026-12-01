import uuid
from datetime import UTC, datetime
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import AsyncSessionLocal
from app.db.tenant import tenant_session
from app.models.aluno import Aluno

router = APIRouter(prefix="/auth", tags=["auth"])


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    academia_id: str | None = None
    aluno_id: str | None = None
    tela_id: str | None = None
    academia_nome: str | None = None
    anunciante_id: str | None = None
    anunciante_nome: str | None = None


class GoogleConfigOut(BaseModel):
    enabled: bool
    client_id: str
    hosted_domain: str = ""
    # botões "Ver demonstração" nas telas de login
    demo: bool = False


class GoogleCredentialIn(BaseModel):
    credential: str = Field(min_length=1, max_length=16_384)


GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


@router.get("/google/config", response_model=GoogleConfigOut)
async def google_config() -> GoogleConfigOut:
    return GoogleConfigOut(
        enabled=bool(settings.google_login_enabled and settings.google_client_id),
        client_id=settings.google_client_id,
        hosted_domain=settings.google_allowed_hosted_domain,
        demo=settings.enable_demo_login,
    )


async def _verify_google_credential(credential: str) -> dict[str, str]:
    if not settings.google_client_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Login do Google não está configurado no servidor.",
        )
    try:
        async with httpx.AsyncClient(timeout=10) as http:
            response = await http.get(GOOGLE_TOKENINFO_URL, params={"id_token": credential})
    except httpx.HTTPError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "Não foi possível validar a credencial do Google.",
        ) from exc
    if response.status_code != status.HTTP_200_OK:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credencial do Google inválida.")
    try:
        claims = response.json()
    except ValueError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Resposta inválida do Google.") from exc
    if not isinstance(claims, dict):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credencial do Google inválida.")

    if claims.get("aud") != settings.google_client_id:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Credencial do Google não pertence a este app."
        )
    if claims.get("iss") not in _GOOGLE_ISSUERS:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Emissor da credencial do Google inválido."
        )
    if str(claims.get("email_verified", "")).lower() != "true":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "A conta Google precisa ter o e-mail verificado."
        )
    email = claims.get("email")
    if not isinstance(email, str) or not email.strip():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credencial do Google sem e-mail.")
    try:
        expires_at = int(claims["exp"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Credencial do Google sem validade."
        ) from exc
    if expires_at <= int(datetime.now(UTC).timestamp()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Credencial do Google expirada.")
    if (
        settings.google_allowed_hosted_domain
        and claims.get("hd") != settings.google_allowed_hosted_domain
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "A conta Google não pertence ao domínio permitido."
        )
    email = email.strip().casefold()
    nome = claims.get("name")
    if not isinstance(nome, str) or not nome.strip():
        nome = email.split("@", 1)[0]
    return {"email": email, "nome": nome.strip()[:120]}


async def _buscar_alunos_por_email(academia_id: uuid.UUID, email: str) -> list[Aluno]:
    async with tenant_session(str(academia_id)) as db:
        await db.execute(text("SET TRANSACTION READ ONLY"))
        return list((await db.scalars(select(Aluno).where(func.lower(Aluno.email) == email))).all())


async def _cadastrar_aluno_google(academia_id: uuid.UUID, claims: dict[str, str]) -> list[Aluno]:
    """Cria o aluno pela sessão tenant-scoped (o RLS garante que só entra na
    academia da sessão). Corrida com outro login simultâneo cai na unique
    (academia_id, email): nesse caso relê o aluno que o outro request criou."""
    try:
        async with tenant_session(str(academia_id)) as db:
            aluno = Aluno(
                academia_id=academia_id,
                nome=claims["nome"],
                email=claims["email"],
                mensalidade_centavos=0,
                situacao="pendente",
            )
            db.add(aluno)
            await db.flush()
        return [aluno]
    except IntegrityError:
        return await _buscar_alunos_por_email(academia_id, claims["email"])


@router.post("/google", response_model=TokenOut)
async def login_google(body: GoogleCredentialIn) -> TokenOut:
    if not settings.google_login_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Login do Google não está habilitado.")
    claims = await _verify_google_credential(body.credential)
    if not settings.google_default_academia_id:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Configure GOOGLE_DEFAULT_ACADEMIA_ID para habilitar o login do Google.",
        )
    try:
        academia_id = uuid.UUID(settings.google_default_academia_id)
    except ValueError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "GOOGLE_DEFAULT_ACADEMIA_ID inválido.",
        ) from exc

    # A sessão define o tenant via SET LOCAL antes da consulta. Não há
    # conexão privilegiada nem leitura global que contorne o RLS.
    alunos = await _buscar_alunos_por_email(academia_id, claims["email"])
    if not alunos and settings.google_self_signup:
        alunos = await _cadastrar_aluno_google(academia_id, claims)
    if not alunos:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Nenhum aluno cadastrado nesta academia usa este e-mail Google.",
        )
    if len(alunos) > 1:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Este e-mail está associado a mais de um aluno; selecione a academia.",
        )
    aluno = alunos[0]
    token = create_access_token(
        subject=str(aluno.id),
        type="aluno",
        academia_id=aluno.academia_id,
        aluno_id=aluno.id,
    )
    return TokenOut(
        access_token=token,
        academia_id=str(aluno.academia_id),
        aluno_id=str(aluno.id),
    )


@router.post("/google/gestor", response_model=TokenOut)
async def login_google_gestor(body: GoogleCredentialIn) -> TokenOut:
    """Login do painel da academia. Só entra quem foi cadastrado em `gestores`
    (scripts/criar_gestor.py); não há autocadastro de gestor."""
    if not settings.google_login_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Login do Google não está habilitado.")
    claims = await _verify_google_credential(body.credential)
    async with AsyncSessionLocal() as db:
        linha = (
            await db.execute(
                text("SELECT gestor_id, academia_id, academia_nome FROM gestor_por_email(:email)"),
                {"email": claims["email"]},
            )
        ).first()
    if linha is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Este e-mail Google não é gestor de nenhuma academia ativa.",
        )
    token = create_access_token(
        subject=str(linha.gestor_id), type="gestor", academia_id=linha.academia_id
    )
    return TokenOut(
        access_token=token,
        academia_id=str(linha.academia_id),
        academia_nome=linha.academia_nome,
    )


@router.post("/google/anunciante", response_model=TokenOut)
async def login_google_anunciante(body: GoogleCredentialIn) -> TokenOut:
    """Login do painel do anunciante. Só entra quem foi cadastrado em
    `usuarios_anunciante` (scripts/criar_usuario_anunciante.py)."""
    if not settings.google_login_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Login do Google não está habilitado.")
    claims = await _verify_google_credential(body.credential)
    async with AsyncSessionLocal() as db:
        linha = (
            await db.execute(
                text("SELECT anunciante_id, anunciante_nome FROM anunciante_por_email(:email)"),
                {"email": claims["email"]},
            )
        ).first()
    if linha is None:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Este e-mail Google não tem acesso a nenhum anunciante ativo.",
        )
    token = create_access_token(subject=str(linha.anunciante_id), type="anunciante")
    return TokenOut(
        access_token=token,
        anunciante_id=str(linha.anunciante_id),
        anunciante_nome=linha.anunciante_nome,
    )


@router.post("/demo", response_model=TokenOut)
async def login_demo(
    perfil: Literal["aluno", "gestor", "anunciante", "tela"] = "aluno",
) -> TokenOut:
    """Sessão de demonstração por perfil (só com ENABLE_DEMO_LOGIN=true), para
    apresentar o sistema sem conta Google. Gestor e anunciante entram só leitura
    (ver `get_current_user`); o aluno demo pode treinar normalmente."""
    if not settings.enable_demo_login:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    academia_id = uuid.UUID(settings.demo_academia_id)
    async with AsyncSessionLocal() as db:
        nomes = (
            await db.execute(
                text(
                    "SELECT (SELECT nome FROM academias WHERE id = :a) AS academia, "
                    "(SELECT nome FROM anunciantes WHERE id = :n) AS anunciante"
                ),
                {"a": academia_id, "n": uuid.UUID(settings.demo_anunciante_id)},
            )
        ).one()
    if perfil == "tela":
        tela_id = uuid.UUID(settings.demo_tela_id)
        token = create_access_token(
            subject=str(tela_id), type="tela", academia_id=academia_id, demo=True
        )
        return TokenOut(access_token=token, academia_id=str(academia_id), tela_id=str(tela_id))
    if perfil == "anunciante":
        anunciante_id = uuid.UUID(settings.demo_anunciante_id)
        token = create_access_token(subject=str(anunciante_id), type="anunciante", demo=True)
        return TokenOut(
            access_token=token,
            anunciante_id=str(anunciante_id),
            anunciante_nome=f"{nomes.anunciante} (demonstração)" if nomes.anunciante else None,
        )
    nome_academia = f"{nomes.academia} (demonstração)" if nomes.academia else None
    if perfil == "gestor":
        token = create_access_token(
            subject=str(academia_id), type="gestor", academia_id=academia_id, demo=True
        )
        return TokenOut(
            access_token=token, academia_id=str(academia_id), academia_nome=nome_academia
        )
    aluno_id = uuid.UUID(settings.demo_aluno_id)
    token = create_access_token(
        subject=str(aluno_id), type="aluno", academia_id=academia_id, aluno_id=aluno_id, demo=True
    )
    return TokenOut(
        access_token=token,
        academia_id=str(academia_id),
        aluno_id=str(aluno_id),
        academia_nome=nome_academia,
    )

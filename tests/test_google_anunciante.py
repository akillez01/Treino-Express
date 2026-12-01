"""Login do anunciante pelo Google, contra Postgres real."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import text

from app.api.v1 import auth
from app.core.config import settings
from app.core.security import decode_access_token


def _patch_tokeninfo(monkeypatch, email: str):
    payload = {
        "aud": "google-client-id",
        "iss": "https://accounts.google.com",
        "email": email,
        "email_verified": "true",
        "exp": int((datetime.now(UTC) + timedelta(minutes=5)).timestamp()),
    }
    real_client = httpx.AsyncClient

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload, request=request)

    monkeypatch.setattr(
        auth.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs),
    )


@pytest.fixture
def google_on(monkeypatch):
    monkeypatch.setattr(settings, "google_login_enabled", True)
    monkeypatch.setattr(settings, "google_client_id", "google-client-id")
    monkeypatch.setattr(settings, "google_allowed_hosted_domain", "")


async def _anunciante_com_usuario(admin_sessionmaker, email, ativo=True):
    async with admin_sessionmaker() as session:
        async with session.begin():
            anunciante_id = (
                await session.execute(
                    text(
                        "INSERT INTO anunciantes (nome, email_contato) "
                        "VALUES ('Loja Teste', 'loja@teste.com') RETURNING id"
                    )
                )
            ).scalar_one()
            await session.execute(
                text(
                    "INSERT INTO usuarios_anunciante (anunciante_id, email, ativo) "
                    "VALUES (:a, :e, :at)"
                ),
                {"a": anunciante_id, "e": email, "at": ativo},
            )
    return anunciante_id


@pytest.mark.asyncio
async def test_usuario_do_anunciante_recebe_token_do_anunciante(
    monkeypatch, google_on, admin_sessionmaker
):
    email = f"loja-{uuid.uuid4().hex[:8]}@gmail.com"
    anunciante_id = await _anunciante_com_usuario(admin_sessionmaker, email)
    _patch_tokeninfo(monkeypatch, email.upper())

    resposta = await auth.login_google_anunciante(auth.GoogleCredentialIn(credential="id-token"))

    payload = decode_access_token(resposta.access_token)
    assert payload.type == "anunciante"
    assert payload.sub == str(anunciante_id)
    assert payload.academia_id is None
    assert resposta.anunciante_nome == "Loja Teste"


@pytest.mark.asyncio
async def test_email_sem_acesso_de_anunciante_e_recusado(monkeypatch, google_on):
    _patch_tokeninfo(monkeypatch, f"ninguem-{uuid.uuid4().hex[:8]}@gmail.com")
    with pytest.raises(auth.HTTPException) as error:
        await auth.login_google_anunciante(auth.GoogleCredentialIn(credential="id-token"))
    assert error.value.status_code == 403


@pytest.mark.asyncio
async def test_usuario_inativo_e_recusado(monkeypatch, google_on, admin_sessionmaker):
    email = f"inativo-{uuid.uuid4().hex[:8]}@gmail.com"
    await _anunciante_com_usuario(admin_sessionmaker, email, ativo=False)
    _patch_tokeninfo(monkeypatch, email)
    with pytest.raises(auth.HTTPException) as error:
        await auth.login_google_anunciante(auth.GoogleCredentialIn(credential="id-token"))
    assert error.value.status_code == 403


@pytest.mark.asyncio
async def test_role_da_api_nao_le_usuarios_anunciante():
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        with pytest.raises(Exception, match="permission denied"):
            await db.execute(text("SELECT * FROM usuarios_anunciante"))

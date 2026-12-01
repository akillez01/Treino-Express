"""Autocadastro pelo login do Google, contra Postgres real (RLS ativo)."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import func, select

from app.api.v1 import auth
from app.core.config import settings
from app.models.aluno import Aluno


def _patch_tokeninfo(monkeypatch, email: str, name: str | None = "Maria Silva"):
    payload = {
        "aud": "google-client-id",
        "iss": "https://accounts.google.com",
        "email": email,
        "email_verified": "true",
        "exp": int((datetime.now(UTC) + timedelta(minutes=5)).timestamp()),
    }
    if name is not None:
        payload["name"] = name
    real_client = httpx.AsyncClient

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=payload, request=request)

    monkeypatch.setattr(
        auth.httpx,
        "AsyncClient",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler), **kwargs),
    )


@pytest.fixture
def signup_settings(monkeypatch, duas_academias):
    monkeypatch.setattr(settings, "google_login_enabled", True)
    monkeypatch.setattr(settings, "google_client_id", "google-client-id")
    monkeypatch.setattr(settings, "google_allowed_hosted_domain", "")
    monkeypatch.setattr(settings, "google_default_academia_id", str(duas_academias["academia_a"]))
    monkeypatch.setattr(settings, "google_self_signup", True)
    return duas_academias


async def _alunos_com_email(admin_sessionmaker, email: str) -> list[Aluno]:
    async with admin_sessionmaker() as session:
        return list(
            (await session.scalars(select(Aluno).where(func.lower(Aluno.email) == email))).all()
        )


@pytest.mark.asyncio
async def test_autocadastro_cria_aluno_pendente_na_academia_padrao(
    monkeypatch, signup_settings, admin_sessionmaker
):
    email = f"novo-{uuid.uuid4().hex[:8]}@gmail.com"
    _patch_tokeninfo(monkeypatch, email.upper())

    primeiro = await auth.login_google(auth.GoogleCredentialIn(credential="id-token"))
    segundo = await auth.login_google(auth.GoogleCredentialIn(credential="id-token"))

    assert primeiro.access_token and primeiro.aluno_id == segundo.aluno_id
    assert primeiro.academia_id == str(signup_settings["academia_a"])
    alunos = await _alunos_com_email(admin_sessionmaker, email)
    assert len(alunos) == 1
    aluno = alunos[0]
    assert aluno.academia_id == signup_settings["academia_a"]
    assert aluno.nome == "Maria Silva"
    assert aluno.situacao == "pendente"
    assert aluno.mensalidade_centavos == 0


@pytest.mark.asyncio
async def test_autocadastro_sem_nome_usa_parte_local_do_email(
    monkeypatch, signup_settings, admin_sessionmaker
):
    local = f"semnome{uuid.uuid4().hex[:8]}"
    _patch_tokeninfo(monkeypatch, f"{local}@gmail.com", name=None)
    await auth.login_google(auth.GoogleCredentialIn(credential="id-token"))
    alunos = await _alunos_com_email(admin_sessionmaker, f"{local}@gmail.com")
    assert [a.nome for a in alunos] == [local]


@pytest.mark.asyncio
async def test_login_de_aluno_existente_nao_duplica(
    monkeypatch, signup_settings, admin_sessionmaker
):
    async with admin_sessionmaker() as session:
        existente = await session.get(Aluno, signup_settings["aluno_a"])
        email = existente.email
    _patch_tokeninfo(monkeypatch, email)
    resposta = await auth.login_google(auth.GoogleCredentialIn(credential="id-token"))
    assert resposta.aluno_id == str(signup_settings["aluno_a"])
    assert len(await _alunos_com_email(admin_sessionmaker, email)) == 1


@pytest.mark.asyncio
async def test_autocadastro_desligado_continua_recusando(
    monkeypatch, signup_settings, admin_sessionmaker
):
    monkeypatch.setattr(settings, "google_self_signup", False)
    email = f"fora-{uuid.uuid4().hex[:8]}@gmail.com"
    _patch_tokeninfo(monkeypatch, email)
    with pytest.raises(auth.HTTPException) as error:
        await auth.login_google(auth.GoogleCredentialIn(credential="id-token"))
    assert error.value.status_code == 403
    assert await _alunos_com_email(admin_sessionmaker, email) == []

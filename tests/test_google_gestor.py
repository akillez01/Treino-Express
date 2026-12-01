"""Login do gestor pelo Google, contra Postgres real."""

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


async def _criar_gestor(admin_sessionmaker, academia_id, email, ativo=True):
    async with admin_sessionmaker() as session:
        async with session.begin():
            await session.execute(
                text("INSERT INTO gestores (academia_id, email, ativo) VALUES (:a, :e, :at)"),
                {"a": academia_id, "e": email, "at": ativo},
            )


@pytest.mark.asyncio
async def test_gestor_cadastrado_recebe_token_da_propria_academia(
    monkeypatch, google_on, duas_academias, admin_sessionmaker
):
    email = f"gestor-{uuid.uuid4().hex[:8]}@gmail.com"
    await _criar_gestor(admin_sessionmaker, duas_academias["academia_b"], email)
    _patch_tokeninfo(monkeypatch, email.upper())

    resposta = await auth.login_google_gestor(auth.GoogleCredentialIn(credential="id-token"))

    payload = decode_access_token(resposta.access_token)
    assert payload.type == "gestor"
    assert str(payload.academia_id) == str(duas_academias["academia_b"])
    assert resposta.academia_nome == "Academia B"


@pytest.mark.asyncio
async def test_email_sem_cadastro_de_gestor_e_recusado(monkeypatch, google_on, duas_academias):
    _patch_tokeninfo(monkeypatch, f"ninguem-{uuid.uuid4().hex[:8]}@gmail.com")
    with pytest.raises(auth.HTTPException) as error:
        await auth.login_google_gestor(auth.GoogleCredentialIn(credential="id-token"))
    assert error.value.status_code == 403


@pytest.mark.asyncio
async def test_gestor_inativo_e_recusado(
    monkeypatch, google_on, duas_academias, admin_sessionmaker
):
    email = f"inativo-{uuid.uuid4().hex[:8]}@gmail.com"
    await _criar_gestor(admin_sessionmaker, duas_academias["academia_a"], email, ativo=False)
    _patch_tokeninfo(monkeypatch, email)
    with pytest.raises(auth.HTTPException) as error:
        await auth.login_google_gestor(auth.GoogleCredentialIn(credential="id-token"))
    assert error.value.status_code == 403


@pytest.mark.asyncio
async def test_role_da_api_nao_le_a_tabela_de_gestores(duas_academias):
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        with pytest.raises(Exception, match="permission denied"):
            await db.execute(text("SELECT * FROM gestores"))

"""Login de demonstração: painéis só leitura, aluno demo treina normalmente."""

import pytest

from app.core.config import settings
from tests.conftest import auth_header


@pytest.fixture
def demo_ligado(monkeypatch, duas_academias):
    monkeypatch.setattr(settings, "enable_demo_login", True)
    monkeypatch.setattr(settings, "demo_academia_id", str(duas_academias["academia_a"]))
    monkeypatch.setattr(settings, "demo_aluno_id", str(duas_academias["aluno_a"]))
    return duas_academias


async def _token(client, perfil: str) -> dict:
    r = await client.post("/v1/auth/demo", params={"perfil": perfil})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.asyncio
async def test_demo_desligado_nao_existe(client, monkeypatch):
    monkeypatch.setattr(settings, "enable_demo_login", False)
    r = await client.post("/v1/auth/demo", params={"perfil": "gestor"})
    assert r.status_code == 404
    assert (await client.get("/v1/auth/google/config")).json()["demo"] is False


@pytest.mark.asyncio
async def test_gestor_demo_ve_mas_nao_altera(client, demo_ligado):
    sessao = await _token(client, "gestor")
    assert sessao["academia_nome"] == "Academia A (demonstração)"
    h = auth_header(sessao["access_token"])
    assert (await client.get("/v1/academia/alunos", headers=h)).status_code == 200
    r = await client.put(
        f"/v1/academia/alunos/{demo_ligado['aluno_a']}/ficha",
        json={
            "divisoes": [{"letra": "A", "itens": [{"exercicio_id": str(demo_ligado["aluno_a"])}]}]
        },
        headers=h,
    )
    assert r.status_code == 403 and "demonstração" in r.json()["detail"]
    r = await client.delete(f"/v1/academia/alunos/{demo_ligado['aluno_a']}/ficha", headers=h)
    assert r.status_code == 403


@pytest.mark.asyncio
async def test_anunciante_demo_nao_altera(client, demo_ligado):
    h = auth_header((await _token(client, "anunciante"))["access_token"])
    r = await client.patch(
        "/v1/anunciante/campanhas/00000000-0000-0000-0000-000000000000",
        json={"ativa": False},
        headers=h,
    )
    assert r.status_code == 403, r.text


@pytest.mark.asyncio
async def test_aluno_demo_treina(client, demo_ligado):
    sessao = await _token(client, "aluno")
    assert sessao["aluno_id"] == str(demo_ligado["aluno_a"])
    r = await client.post(
        "/v1/treinos/gerar",
        json={"minutos": 30, "foco": "pernas"},
        headers=auth_header(sessao["access_token"]),
    )
    assert r.status_code == 200, r.text
    assert (await client.get("/v1/auth/google/config")).json()["demo"] is True

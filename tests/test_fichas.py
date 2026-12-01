"""Ficha do professor e execução série por série, contra Postgres real (RLS)."""

import pytest
from sqlalchemy import text

from app.core.security import create_access_token
from app.services import ficha_service
from tests.conftest import auth_header


def _gestor(academia_id) -> dict[str, str]:
    return auth_header(
        create_access_token(subject=str(academia_id), type="gestor", academia_id=academia_id)
    )


async def _ids(admin_sessionmaker, *nomes: str) -> dict[str, str]:
    async with admin_sessionmaker() as s:
        linhas = (
            await s.execute(
                text(
                    "SELECT DISTINCT ON (nome) nome, id::text FROM exercicios "
                    "WHERE academia_id IS NULL AND nome = ANY(:n) ORDER BY nome"
                ),
                {"n": list(nomes)},
            )
        ).all()
    return dict(linhas)


async def _ficha_padrao(admin_sessionmaker) -> dict:
    ex = await _ids(admin_sessionmaker, "Esteira", "Agachamento Hack", "Prancha", "Abdutora")
    return {
        "professor": "Professor Teste",
        "objetivo": "Qualidade de vida",
        "descanso_series_s": 60,
        "descanso_aparelhos_s": 90,
        "valida_ate": "2099-12-31",
        "divisoes": [
            {
                "letra": "A",
                "dias": [1, 3, 5],
                "itens": [
                    {"exercicio_id": ex["Esteira"], "duracao_s": 900},
                    {
                        "exercicio_id": ex["Agachamento Hack"],
                        "aparelho": "18",
                        "series": 4,
                        "repeticoes": "15",
                        "nome_exibicao": "Agach. Hack",
                    },
                ],
            },
            {
                "letra": "B",
                "dias": [2, 4],
                "itens": [
                    {
                        "exercicio_id": ex["Abdutora"],
                        "aparelho": "14",
                        "series": 4,
                        "repeticoes": "15",
                    },
                    {"exercicio_id": ex["Prancha"], "series": 4, "duracao_s": 30},
                ],
            },
        ],
    }


@pytest.mark.asyncio
async def test_professor_monta_ficha_e_aluno_executa_serie_por_serie(
    client, duas_academias, admin_sessionmaker
):
    a = duas_academias
    corpo = await _ficha_padrao(admin_sessionmaker)

    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    assert r.status_code == 200, r.text
    ficha = r.json()
    assert [d["letra"] for d in ficha["divisoes"]] == ["A", "B"]
    hack = ficha["divisoes"][0]["itens"][1]
    assert (
        hack["nome"] == "Agach. Hack"
        and hack["aparelho"] == "18"
        and hack["prescricao"] == "4 × 15"
    )
    assert ficha["divisoes"][0]["itens"][0]["prescricao"] == "15 min"
    assert ficha["divisoes"][1]["itens"][1]["prescricao"] == '4 × 30"'

    r = await client.get("/v1/ficha", headers=auth_header(a["token_a"]))
    assert r.status_code == 200 and r.json()["id"] == ficha["id"]
    assert r.json()["proxima_divisao_id"] is not None

    divisao_a = ficha["divisoes"][0]["id"]
    r = await client.post(f"/v1/treinos/ficha/{divisao_a}", headers=auth_header(a["token_a"]))
    assert r.status_code == 200, r.text
    treino = r.json()
    assert treino["ficha_letra"] == "A" and treino["descanso_aparelhos_s"] == 90
    ex2 = treino["exercicios"][1]
    assert ex2["aparelho"] == "18" and ex2["series_total"] == 4 and ex2["series"] == "4x15"
    assert (
        treino["exercicios"][0]["tipo"] == "cardio" and treino["exercicios"][0]["duracao_s"] == 900
    )

    tid = treino["treino_id"]
    for carga in (40, 50, 45, 50):
        r = await client.post(
            f"/v1/treinos/{tid}/exercicio/2/serie",
            json={"carga_kg": carga, "repeticoes": 15},
            headers=auth_header(a["token_a"]),
        )
        assert r.status_code == 200, r.text
    feito = r.json()["exercicios"][1]
    assert feito["series_feitas"] == 4 and feito["carga"] == "50 kg"

    r = await client.post(
        f"/v1/treinos/{tid}/exercicio/2/serie", json={}, headers=auth_header(a["token_a"])
    )
    assert r.status_code == 409

    # próximo treino da divisão A já vem com a carga usada da última vez
    r = await client.post(f"/v1/treinos/ficha/{divisao_a}", headers=auth_header(a["token_a"]))
    assert r.json()["exercicios"][1]["carga"] == "50 kg"


@pytest.mark.asyncio
async def test_outra_academia_nao_ve_nem_executa_a_ficha(
    client, duas_academias, admin_sessionmaker
):
    a = duas_academias
    corpo = await _ficha_padrao(admin_sessionmaker)
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    divisao = r.json()["divisoes"][0]["id"]

    r = await client.get(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", headers=_gestor(a["academia_b"])
    )
    assert r.status_code == 404
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_b"])
    )
    assert r.status_code == 404
    r = await client.post(f"/v1/treinos/ficha/{divisao}", headers=auth_header(a["token_b"]))
    assert r.status_code == 404
    r = await client.get("/v1/ficha", headers=auth_header(a["token_b"]))
    assert r.status_code == 200 and r.json() is None


@pytest.mark.asyncio
async def test_resalvar_mantem_id_da_divisao_e_remove_letras_tiradas(
    client, duas_academias, admin_sessionmaker
):
    a = duas_academias
    corpo = await _ficha_padrao(admin_sessionmaker)
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    id_b = r.json()["divisoes"][1]["id"]

    corpo["divisoes"] = corpo["divisoes"][1:]  # tira a divisão A
    corpo["divisoes"][0]["dias"] = [1]
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    assert r.status_code == 200
    divisoes = r.json()["divisoes"]
    assert [d["letra"] for d in divisoes] == ["B"] and divisoes[0]["id"] == id_b
    assert divisoes[0]["dias"] == [1]


@pytest.mark.asyncio
async def test_mesmo_dia_em_duas_divisoes_e_recusado(client, duas_academias, admin_sessionmaker):
    a = duas_academias
    corpo = await _ficha_padrao(admin_sessionmaker)
    corpo["divisoes"][1]["dias"] = [1]
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    assert r.status_code == 422


@pytest.mark.asyncio
async def test_busca_entende_abreviacao_da_ficha_impressa(client, duas_academias):
    h = _gestor(duas_academias["academia_a"])
    r = await client.get("/v1/academia/exercicios", params={"q": "AGACH. HACK"}, headers=h)
    assert r.status_code == 200
    nomes = [e["nome"] for e in r.json()]
    assert nomes[0] == "Agachamento Hack"
    for linha, esperado in (
        ("ABD. PRANCHA", "Prancha"),
        ("AGACH. SUMO", "Agachamento Sumô"),
        ("BICEPS MAQUINA", "Bíceps na Máquina"),
        ("TRICEPS INVERSO", "Tríceps Inverso na Polia"),
        ("SUPINO INCLI. C/ H", "Supino Inclinado com Halteres"),
    ):
        r = await client.get("/v1/academia/exercicios", params={"q": linha}, headers=h)
        nomes = [e["nome"] for e in r.json()]
        assert esperado in nomes[:3], (linha, nomes[:5])
    r = await client.get("/v1/academia/exercicios", params={"q": "rosca martelo"}, headers=h)
    assert any("Martelo" in e["nome"] for e in r.json())
    assert all(e["imagens"] for e in r.json())


def test_prescricao_como_na_ficha_impressa():
    assert ficha_service.prescricao(4, "15", None) == "4 × 15"
    assert ficha_service.prescricao(None, None, 900) == "15 min"
    assert ficha_service.prescricao(4, None, 30) == '4 × 30"'
    assert ficha_service.prescricao(None, None, None) == "Livre"


@pytest.mark.asyncio
async def test_pular_aparelho_ocupado_e_voltar_depois(client, duas_academias, admin_sessionmaker):
    a = duas_academias
    corpo = await _ficha_padrao(admin_sessionmaker)
    r = await client.put(
        f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=_gestor(a["academia_a"])
    )
    divisao = r.json()["divisoes"][0]["id"]
    tid = (
        await client.post(f"/v1/treinos/ficha/{divisao}", headers=auth_header(a["token_a"]))
    ).json()["treino_id"]
    h = auth_header(a["token_a"])

    r = await client.post(f"/v1/treinos/{tid}/exercicio/2/concluir", headers=h)
    assert r.json() == {**r.json(), "proximo_ordem": 1, "treino_concluido": False}
    r = await client.post(f"/v1/treinos/{tid}/exercicio/1/concluir", headers=h)
    assert r.json()["treino_concluido"] is True


def test_toda_foto_da_biblioteca_existe_no_projeto():
    import json
    from pathlib import Path

    raiz = Path(__file__).resolve().parents[1]
    dados = json.loads((raiz / "app" / "data" / "biblioteca_exercicios.json").read_text())
    publico = raiz / "web" / "public"
    faltando = [
        img for e in dados for img in e["imagens"] if not (publico / img.lstrip("/")).is_file()
    ]
    assert not faltando, faltando[:5]
    assert all(not img.startswith("http") for e in dados for img in e["imagens"])


@pytest.mark.asyncio
async def test_mover_dia_de_uma_divisao_para_outra(client, duas_academias, admin_sessionmaker):
    a = duas_academias
    h = _gestor(a["academia_a"])
    corpo = await _ficha_padrao(admin_sessionmaker)
    corpo["divisoes"][0]["dias"], corpo["divisoes"][1]["dias"] = [1, 3, 5, 6], [2, 4]
    r = await client.put(f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=h)
    assert r.status_code == 200
    corpo["divisoes"][0]["dias"], corpo["divisoes"][1]["dias"] = [1, 3, 5], [2, 4, 6]
    r = await client.put(f"/v1/academia/alunos/{a['aluno_a']}/ficha", json=corpo, headers=h)
    assert [d["dias"] for d in r.json()["divisoes"]] == [[1, 3, 5], [2, 4, 6]]
    r = await client.get(f"/v1/academia/alunos/{a['aluno_a']}/ficha", headers=h)
    assert [d["dias"] for d in r.json()["divisoes"]] == [[1, 3, 5], [2, 4, 6]]


@pytest.mark.asyncio
async def test_aluno_monta_edita_e_so_mexe_no_proprio_treino(
    client, duas_academias, admin_sessionmaker
):
    a = duas_academias
    h = auth_header(a["token_a"])
    ex = await _ids(admin_sessionmaker, "Esteira", "Agachamento Hack", "Prancha", "Abdutora")

    r = await client.get("/v1/exercicios", params={"q": "agach hack"}, headers=h)
    assert r.status_code == 200 and r.json()[0]["nome"] == "Agachamento Hack"

    r = await client.post(
        "/v1/treinos/montar",
        json={"exercicio_ids": [ex["Agachamento Hack"], ex["Esteira"]]},
        headers=h,
    )
    assert r.status_code == 200, r.text
    treino = r.json()
    hack, esteira = treino["exercicios"]
    assert hack["series_total"] == 4 and hack["repeticoes"] == "10"  # série padrão 4x10
    assert esteira["duracao_s"] == 900 and esteira["series_total"] is None
    tid = treino["treino_id"]

    r = await client.post(
        f"/v1/treinos/{tid}/exercicios", json={"exercicio_id": ex["Prancha"]}, headers=h
    )
    assert [e["nome"] for e in r.json()["exercicios"]][-1] == "Prancha"
    assert r.json()["exercicios"][-1]["duracao_s"] == 30
    r = await client.delete(f"/v1/treinos/{tid}/exercicio/2", headers=h)
    assert len(r.json()["exercicios"]) == 2

    # outro aluno da mesma academia não enxerga nem altera
    async with admin_sessionmaker() as s, s.begin():
        outro = (
            await s.execute(
                text(
                    "INSERT INTO alunos (academia_id, nome, email, mensalidade_centavos) "
                    "VALUES (:a, 'Outro', :e, 0) RETURNING id"
                ),
                {"a": a["academia_a"], "e": f"outro-{tid[:8]}@teste.com"},
            )
        ).scalar_one()
    from app.core.security import create_access_token

    h2 = auth_header(
        create_access_token(
            subject=str(outro), type="aluno", academia_id=a["academia_a"], aluno_id=outro
        )
    )
    assert (await client.get(f"/v1/treinos/{tid}", headers=h2)).status_code == 404
    r = await client.post(
        f"/v1/treinos/{tid}/exercicios", json={"exercicio_id": ex["Abdutora"]}, headers=h2
    )
    assert r.status_code == 404
    assert (await client.delete(f"/v1/treinos/{tid}/exercicio/1", headers=h2)).status_code == 404


@pytest.mark.asyncio
async def test_treino_rapido_vem_serie_por_serie(client, duas_academias):
    h = auth_header(duas_academias["token_a"])
    r = await client.post("/v1/treinos/gerar", json={"minutos": 30, "foco": "pernas"}, headers=h)
    assert r.status_code == 200
    assert all(e["series_total"] or e["duracao_s"] for e in r.json()["exercicios"])

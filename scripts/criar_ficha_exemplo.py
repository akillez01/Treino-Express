"""Cadastra a ficha de exemplo (Treino A e B do SESC Tocantins) para um aluno.

Usa a conexão administrativa só para abrir a sessão; a gravação passa pelo
mesmo serviço do painel (`ficha_service.salvar_ficha`), com o tenant definido.

Uso:
    PYTHONPATH=. uv run python scripts/criar_ficha_exemplo.py <email-do-aluno>
"""

import asyncio
import sys
from datetime import date

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.schemas.ficha import FichaIn
from app.services import ficha_service

# (exercício do catálogo, nome como na ficha, aparelho, séries, repetições, duração em s)
TREINO_A = [
    ("Esteira", "Esteira", None, None, None, 15 * 60),
    ("Bíceps na Máquina", "Bíceps máquina", "3", 4, "15", None),
    ("Puxada Frontal", "Puxada frontal c/ barra", "25", 4, "15", None),
    ("Pegada Supinada", "Puxada supinada", "25", 4, "15", None),
    ("Remada em Polia Baixa", "Remada baixa c/ triângulo", "25", 4, "15", None),
    ("Elevações Laterais", "Elevação lateral c/ halteres", None, 4, "15", None),
    ("Supino Inclinado com Halteres", "Supino inclinado c/ halteres", "22", 4, "15", None),
    ("Supino com Barra", "Supino reto", "21", 4, "15", None),
    ("Tríceps Inverso na Polia", "Tríceps inverso", "24", 4, "15", None),
    ("Abdominal Infra", "Abdominal infra", None, 3, "15", None),
]
TREINO_B = [
    ("Bicicleta", "Bicicleta", None, None, None, 10 * 60),
    ("Abdutora", "Abdutora", "14", 4, "15", None),
    ("Agachamento Hack", "Agachamento hack", "18", None, None, None),
    ("Agachamento Sumô", "Agachamento sumô", None, None, None, None),
    ("Máquina Extensora", "Extensora unilateral", "6", 4, "15", None),
    ("Máquina Flexora", "Flexora horizontal", "12", 4, "15", None),
    ("Prensa de Pernas", "Leg 45°", "27", 4, "15", None),
    ("Glúteo na Máquina", "Glúteo máquina", "11", 4, "15", None),
    ("Panturrilha em Pé", "Panturrilha máquina", "28", 4, "15", None),
    ("Prancha", "Abdominal prancha", None, 4, None, 30),
]


async def main(email: str) -> None:
    engine = create_async_engine(settings.migrations_database_url)
    Sessao = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with Sessao() as db, db.begin():
            aluno = (
                await db.execute(
                    text("SELECT id, academia_id, nome FROM alunos WHERE lower(email) = lower(:e)"),
                    {"e": email},
                )
            ).first()
            if aluno is None:
                raise SystemExit(f"Nenhum aluno com o e-mail {email}.")
            await db.execute(
                text("SELECT set_config('app.academia_id', :a, true)"),
                {"a": str(aluno.academia_id)},
            )
            nomes = {n for lista in (TREINO_A, TREINO_B) for n, *_ in lista}
            ids = dict(
                (
                    await db.execute(
                        text(
                            "SELECT DISTINCT ON (nome) nome, id FROM exercicios "
                            "WHERE academia_id IS NULL AND nome = ANY(:n) "
                            "ORDER BY nome, rapido DESC"
                        ),
                        {"n": list(nomes)},
                    )
                ).all()
            )
            if faltando := nomes - ids.keys():
                raise SystemExit(f"Exercícios fora do catálogo: {sorted(faltando)}")

            def itens(lista):
                return [
                    {
                        "exercicio_id": ids[nome],
                        "nome_exibicao": exibicao,
                        "aparelho": aparelho,
                        "series": series,
                        "repeticoes": reps,
                        "duracao_s": duracao,
                    }
                    for nome, exibicao, aparelho, series, reps, duracao in lista
                ]

            ficha = FichaIn(
                professor="Igor Lira de Souza",
                objetivo="Qualidade de vida",
                restricao="Nenhuma",
                observacao="Bom treino",
                descanso_series_s=60,
                descanso_aparelhos_s=90,
                valida_ate=date(2027, 2, 10),
                divisoes=[
                    {"letra": "A", "dias": [1, 3, 5], "itens": itens(TREINO_A)},
                    {"letra": "B", "dias": [2, 4, 6], "itens": itens(TREINO_B)},
                ],
            )
            salva = await ficha_service.salvar_ficha(
                db, academia_id=aluno.academia_id, aluno_id=aluno.id, dados=ficha
            )
        print(
            f"Ficha de {aluno.nome}: "
            + ", ".join(f"Treino {d.letra} ({len(d.itens)} exercícios)" for d in salva.divisoes)
        )
    finally:
        await engine.dispose()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    asyncio.run(main(sys.argv[1]))

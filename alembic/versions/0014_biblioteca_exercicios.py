"""biblioteca completa de exercícios (Free Exercise DB, domínio público)

Carrega app/data/biblioteca_exercicios.json (gerado por
scripts/gerar_biblioteca_exercicios.py) como exercícios globais. Eles servem à
busca do professor ao montar fichas, mas ficam fora do treino rápido
(`rapido = false`). Os exercícios do catálogo principal ganham `fonte_id`,
fotos e termos de busca, e o equivalente importado não é duplicado.

Revision ID: 0014
Revises: 0013
"""

import json
import unicodedata
from pathlib import Path

import sqlalchemy as sa

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

DADOS = Path(__file__).resolve().parents[2] / "app" / "data" / "biblioteca_exercicios.json"

# slug da foto do catálogo principal -> id no Free Exercise DB
CATALOGO_FONTE = {
    "supino-com-barra": "Barbell_Bench_Press_-_Medium_Grip",
    "crucifixo-halteres": "Dumbbell_Flyes",
    "supino-agarre-junto": "Close-Grip_Barbell_Bench_Press",
    "pullover-polia": "Straight-Arm_Pulldown",
    "puxada-triceps": "Triceps_Pushdown",
    "flexao-quadril-barra": "Hanging_Leg_Raise",
    "puxada-frontal": "Wide-Grip_Lat_Pulldown",
    "pegada-supinada": "Underhand_Cable_Pulldowns",
    "puxador-triangulo": "V-Bar_Pulldown",
    "remada-baixa": "Leverage_Iso_Row",
    "remada-curvada": "Bent_Over_Barbell_Row",
    "rosca-direta": "Barbell_Curl",
    "maquina-extensora": "Leg_Extensions",
    "prensa-de-pernas": "Leg_Press",
    "maquina-flexora": "Lying_Leg_Curls",
    "hiperextensoes": "Hyperextensions_Back_Extensions",
    "panturrilha-em-pe": "Standing_Calf_Raises",
    "panturrilha-sentado": "Seated_Calf_Raise",
    "press-militar-halteres": "Dumbbell_Shoulder_Press",
    "elevacoes-laterais": "Side_Lateral_Raise",
    "encolhimento-halteres": "Dumbbell_Shrug",
    "puxada-dorsais-polia-alta": "Full_Range-Of-Motion_Lat_Pulldown",
    "remada-polia-baixa": "Seated_Cable_Rows",
    "rosca-inclinada": "Incline_Dumbbell_Curl",
    "rosca-martelo-polia": "Cable_Hammer_Curls_-_Rope_Attachment",
    "rosca-scott": "Preacher_Curl",
    "rosca-concentrada": "Concentration_Curls",
    "curl-halteres": "Dumbbell_Bicep_Curl",
    "curl-barra-pronacao": "Reverse_Barbell_Curl",
    "biceps-maquina": "Machine_Bicep_Curl",
    "supino-inclinado-halteres": "Incline_Dumbbell_Press",
    "triceps-inverso": "Reverse_Grip_Triceps_Pushdown",
    "abdominal-infra": "Reverse_Crunch",
    "bicicleta": "Bicycling_Stationary",
    "esteira": "Walking_Treadmill",
    "abdutora": "Thigh_Abductor",
    "agachamento-hack": "Hack_Squat",
    "agachamento-sumo": "Plie_Dumbbell_Squat",
    "gluteo-maquina": "One-Legged_Cable_Kickback",
    "prancha": "Plank",
}

# Como o exercício é chamado no dia a dia da academia (entra só na busca)
APELIDOS = {
    "prensa-de-pernas": "leg press leg 45 legpress",
    "supino-com-barra": "supino reto",
    "supino-agarre-junto": "supino pegada fechada supino fechado",
    "maquina-flexora": "flexora horizontal mesa flexora flexora deitada",
    "maquina-extensora": "cadeira extensora extensora",
    "panturrilha-em-pe": "panturrilha maquina gemeos em pe",
    "panturrilha-sentado": "panturrilha sentada gemeos sentado",
    "remada-polia-baixa": "remada baixa triangulo remada sentada",
    "remada-baixa": "remada maquina remada apoiada",
    "puxada-frontal": "puxada alta puxada barra pulldown",
    "pegada-supinada": "puxada supinada puxada inversa",
    "puxador-triangulo": "puxada triangulo puxada fechada",
    "elevacoes-laterais": "elevacao lateral halteres",
    "press-militar-halteres": "desenvolvimento halteres desenvolvimento ombro",
    "puxada-triceps": "triceps polia triceps pulley triceps corda",
    "triceps-inverso": "triceps inverso polia triceps supinado",
    "rosca-direta": "rosca barra biceps barra",
    "curl-halteres": "rosca alternada rosca halteres biceps halteres",
    "rosca-scott": "rosca scott banco scott",
    "biceps-maquina": "rosca maquina biceps maquina",
    "abdominal-infra": "abdominal inferior abd infra",
    "prancha": "abdominal prancha isometria",
    "hiperextensoes": "lombar banco romano extensao lombar",
    "flexao-quadril-barra": "elevacao de pernas barra fixa abdominal suspenso",
    "gluteo-maquina": "gluteo coice gluteo cabo",
    "abdutora": "cadeira abdutora abducao",
    "agachamento-hack": "hack",
    "agachamento-sumo": "agachamento sumo plie",
}


def _sem_acento(t: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn"
    ).lower()


def upgrade() -> None:
    bind = op.get_bind()
    run = bind.exec_driver_sql
    for coluna in (
        "rapido BOOLEAN NOT NULL DEFAULT TRUE",
        "fonte_id TEXT UNIQUE",
        "nome_en TEXT",
        "musculos TEXT[] NOT NULL DEFAULT '{}'",
        "instrucoes_en TEXT[] NOT NULL DEFAULT '{}'",
        "imagens TEXT[] NOT NULL DEFAULT '{}'",
        "busca TEXT NOT NULL DEFAULT ''",
    ):
        run(f"ALTER TABLE exercicios ADD COLUMN {coluna}")

    biblioteca = {e["fonte_id"]: e for e in json.loads(DADOS.read_text())}

    # Catálogo principal: fotos, termos e vínculo com a fonte
    catalogo = bind.execute(
        sa.text(
            "SELECT id, nome, grupo_muscular, imagem_url FROM exercicios WHERE academia_id IS NULL"
        )
    ).all()
    usados: set[str] = set()
    for ex_id, nome, grupo, imagem_url in catalogo:
        slug = (imagem_url or "").rsplit("/", 1)[-1].split(".")[0]
        fonte = CATALOGO_FONTE.get(slug)
        origem = biblioteca.get(fonte) if fonte else None
        params = {
            "id": ex_id,
            "fonte": fonte if fonte and fonte not in usados else None,
            "nome_en": origem["nome_en"] if origem else None,
            "musculos": origem["musculos"] if origem else [],
            "instr": origem["instrucoes_en"] if origem else [],
            "imagens": [f"/exercicios/demo/{slug}-0.webp", f"/exercicios/demo/{slug}-1.webp"]
            if fonte
            else [],
            "busca": _sem_acento(
                " ".join(
                    filter(None, [nome, grupo, APELIDOS.get(slug), origem and origem["busca"]])
                )
            ),
        }
        if fonte:
            usados.add(fonte)
        bind.execute(
            sa.text(
                """
                UPDATE exercicios SET fonte_id = :fonte, nome_en = :nome_en, musculos = :musculos,
                       instrucoes_en = :instr, imagens = :imagens, busca = :busca
                 WHERE id = :id
                """
            ),
            params,
        )

    linhas = [
        {
            "fonte": e["fonte_id"],
            "nome": e["nome"],
            "nome_en": e["nome_en"],
            "foco": e["foco"],
            "tipo": e["tipo"],
            "equip": e["equipamento"],
            "musculos": e["musculos"],
            "instr": e["instrucoes_en"],
            "imagens": e["imagens"],
            "img": e["imagens"][0],
            "busca": e["busca"],
            "series": "15 min"
            if e["tipo"] == "cardio"
            else "3x30s"
            if e["tipo"] == "isometria"
            else "3x12",
            "grupo": e["musculos"][0] if e["musculos"] else None,
        }
        for fonte, e in biblioteca.items()
        if fonte not in usados
    ]
    bind.execute(
        sa.text(
            """
            INSERT INTO exercicios (academia_id, nome, foco, grupo_muscular, series_padrao, tipo,
                                    equipamento, imagem_url, ordem_preferencial, rapido,
                                    fonte_id, nome_en, musculos, instrucoes_en, imagens, busca)
            VALUES (NULL, :nome, CAST(:foco AS foco_muscular), :grupo, :series, :tipo, :equip,
                    :img, 900, FALSE, :fonte, :nome_en, :musculos, :instr, :imagens, :busca)
            ON CONFLICT (fonte_id) DO NOTHING
            """
        ),
        linhas,
    )
    run(
        "CREATE INDEX idx_exercicios_rapido_foco ON exercicios (foco, ordem_preferencial) "
        "WHERE rapido"
    )


def downgrade() -> None:
    run = op.get_bind().exec_driver_sql
    run("DROP INDEX idx_exercicios_rapido_foco")
    run(
        "DELETE FROM exercicios e WHERE NOT rapido AND NOT EXISTS "
        "(SELECT 1 FROM treino_exercicios te WHERE te.exercicio_id = e.id) "
        "AND NOT EXISTS (SELECT 1 FROM ficha_itens fi WHERE fi.exercicio_id = e.id)"
    )
    for coluna in (
        "busca",
        "imagens",
        "instrucoes_en",
        "musculos",
        "nome_en",
        "fonte_id",
        "rapido",
    ):
        run(f"ALTER TABLE exercicios DROP COLUMN {coluna}")

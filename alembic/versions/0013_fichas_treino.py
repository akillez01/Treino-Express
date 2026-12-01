"""fichas de treino prescritas pelo professor e execução série por série

Uma ficha por aluno (Treino A, B, C...). Cada item aponta para um exercício
do catálogo e guarda o número do aparelho, séries, repetições ou tempo e a
carga sugerida. Ao executar uma divisão, o treino copia os itens para
`treino_exercicios` e cada série feita vira uma linha em `treino_series`.

Também amplia o catálogo com os exercícios das fichas que ainda não existiam
(ordem_preferencial alta: não alteram os treinos rápidos já gerados por foco).

Revision ID: 0013
Revises: 0012
"""

import sqlalchemy as sa

from alembic import op

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

TABELAS_TENANT = ("fichas", "ficha_divisoes", "ficha_itens", "treino_series")

# (nome, foco, series_padrao, tipo, slug, grupo)
NOVOS_EXERCICIOS = [
    ("Bíceps na Máquina", "bracos", "3x12", "forca", "biceps-maquina", "Bíceps"),
    (
        "Supino Inclinado com Halteres",
        "peito_triceps",
        "3x12",
        "forca",
        "supino-inclinado-halteres",
        "Peitoral",
    ),
    ("Tríceps Inverso na Polia", "bracos", "3x12", "forca", "triceps-inverso", "Tríceps"),
    ("Abdominal Infra", "fullbody", "3x15", "forca", "abdominal-infra", "Abdômen"),
    ("Prancha", "fullbody", "3x30s", "isometria", "prancha", "Abdômen"),
    ("Esteira", "cardio", "15 min", "cardio", "esteira", "Cardio"),
    ("Bicicleta", "cardio", "10 min", "cardio", "bicicleta", "Cardio"),
    ("Abdutora", "pernas", "3x15", "forca", "abdutora", "Glúteo médio"),
    ("Agachamento Hack", "pernas", "4x10", "forca", "agachamento-hack", "Quadríceps"),
    ("Agachamento Sumô", "pernas", "3x12", "forca", "agachamento-sumo", "Glúteos"),
    ("Glúteo na Máquina", "pernas", "3x12", "forca", "gluteo-maquina", "Glúteos"),
]


def upgrade() -> None:
    bind = op.get_bind()
    run = bind.exec_driver_sql

    run(
        "ALTER TABLE exercicios ADD COLUMN tipo TEXT NOT NULL DEFAULT 'forca' "
        "CHECK (tipo IN ('forca', 'cardio', 'isometria'))"
    )
    for ordem, (nome, foco, series, tipo, slug, grupo) in enumerate(NOVOS_EXERCICIOS, start=500):
        bind.execute(
            sa.text(
                """
            INSERT INTO exercicios (academia_id, nome, foco, grupo_muscular, series_padrao,
                                    tipo, imagem_url, ordem_preferencial)
            SELECT NULL, :nome, CAST(:foco AS foco_muscular), :grupo, :series, :tipo,
                   :img, :ordem
            WHERE NOT EXISTS (
                SELECT 1 FROM exercicios WHERE academia_id IS NULL AND nome = :nome
            )
            """
            ),
            {
                "nome": nome,
                "foco": foco,
                "grupo": grupo,
                "series": series,
                "tipo": tipo,
                "img": f"/exercicios/{slug}.webp",
                "ordem": ordem,
            },
        )

    run(
        """
        CREATE TABLE fichas (
            id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            academia_id          UUID        NOT NULL REFERENCES academias(id) ON DELETE CASCADE,
            aluno_id             UUID        NOT NULL REFERENCES alunos(id) ON DELETE CASCADE,
            professor            TEXT,
            cref                 TEXT,
            objetivo             TEXT,
            restricao            TEXT,
            observacao           TEXT,
            descanso_series_s    SMALLINT    NOT NULL DEFAULT 60
                                 CHECK (descanso_series_s BETWEEN 0 AND 600),
            descanso_aparelhos_s SMALLINT    NOT NULL DEFAULT 90
                                 CHECK (descanso_aparelhos_s BETWEEN 0 AND 900),
            valida_ate           DATE,
            criada_em            TIMESTAMPTZ NOT NULL DEFAULT now(),
            atualizada_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
            UNIQUE (aluno_id)
        )
        """
    )
    run(
        """
        CREATE TABLE ficha_divisoes (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            academia_id UUID     NOT NULL REFERENCES academias(id) ON DELETE CASCADE,
            ficha_id    UUID     NOT NULL REFERENCES fichas(id) ON DELETE CASCADE,
            letra       TEXT     NOT NULL CHECK (letra ~ '^[A-Z]$'),
            ordem       SMALLINT NOT NULL,
            -- dias da semana em que a divisão é feita (0 = domingo ... 6 = sábado)
            dias        SMALLINT[] NOT NULL DEFAULT '{}'
                        CHECK (dias <@ ARRAY[0,1,2,3,4,5,6]::SMALLINT[]),
            UNIQUE (ficha_id, letra)
        )
        """
    )
    run(
        """
        CREATE TABLE ficha_itens (
            id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            academia_id   UUID     NOT NULL REFERENCES academias(id) ON DELETE CASCADE,
            divisao_id    UUID     NOT NULL REFERENCES ficha_divisoes(id) ON DELETE CASCADE,
            ordem         SMALLINT NOT NULL,
            exercicio_id  UUID     NOT NULL REFERENCES exercicios(id) ON DELETE RESTRICT,
            nome_exibicao TEXT,
            aparelho      TEXT,
            series        SMALLINT CHECK (series BETWEEN 1 AND 20),
            repeticoes    TEXT,
            duracao_s     INTEGER  CHECK (duracao_s BETWEEN 5 AND 7200),
            carga         TEXT,
            observacao    TEXT,
            UNIQUE (divisao_id, ordem)
        )
        """
    )

    run(
        "ALTER TABLE treinos ADD COLUMN ficha_divisao_id UUID "
        "REFERENCES ficha_divisoes(id) ON DELETE SET NULL"
    )
    run("ALTER TABLE treinos ADD COLUMN descanso_aparelhos_s SMALLINT")
    run("CREATE INDEX idx_treinos_ficha ON treinos (aluno_id, ficha_divisao_id, iniciado_em DESC)")
    for coluna in (
        "nome_exibicao TEXT",
        "aparelho TEXT",
        "series_total SMALLINT",
        "repeticoes TEXT",
        "duracao_s INTEGER",
        "series_feitas SMALLINT NOT NULL DEFAULT 0",
    ):
        run(f"ALTER TABLE treino_exercicios ADD COLUMN {coluna}")

    run(
        """
        CREATE TABLE treino_series (
            id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            academia_id         UUID        NOT NULL REFERENCES academias(id) ON DELETE CASCADE,
            treino_exercicio_id UUID        NOT NULL REFERENCES treino_exercicios(id)
                                            ON DELETE CASCADE,
            numero              SMALLINT    NOT NULL,
            carga_kg            NUMERIC(6,1),
            repeticoes          SMALLINT,
            concluida_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
            UNIQUE (treino_exercicio_id, numero)
        )
        """
    )

    for tabela in TABELAS_TENANT:
        run(f"ALTER TABLE {tabela} ENABLE ROW LEVEL SECURITY")
        run(f"ALTER TABLE {tabela} FORCE ROW LEVEL SECURITY")
        run(
            f"""
            CREATE POLICY tenant_isolation ON {tabela}
                USING (academia_id = tenant_atual())
                WITH CHECK (academia_id = tenant_atual())
            """
        )
        run(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {tabela} TO treino_app")


def downgrade() -> None:
    run = op.get_bind().exec_driver_sql
    run("DROP TABLE treino_series")
    for coluna in (
        "nome_exibicao",
        "aparelho",
        "series_total",
        "repeticoes",
        "duracao_s",
        "series_feitas",
    ):
        run(f"ALTER TABLE treino_exercicios DROP COLUMN {coluna}")
    run("DROP INDEX idx_treinos_ficha")
    run("ALTER TABLE treinos DROP COLUMN descanso_aparelhos_s")
    run("ALTER TABLE treinos DROP COLUMN ficha_divisao_id")
    run("DROP TABLE ficha_itens")
    run("DROP TABLE ficha_divisoes")
    run("DROP TABLE fichas")
    for nome, *_ in NOVOS_EXERCICIOS:
        op.get_bind().execute(
            sa.text("DELETE FROM exercicios WHERE academia_id IS NULL AND nome = :n"), {"n": nome}
        )
    run("ALTER TABLE exercicios DROP COLUMN tipo")

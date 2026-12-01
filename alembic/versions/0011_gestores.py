"""gestores da academia (login do painel com Google)

O login do gestor acontece antes de existir tenant na sessão: só sabemos o
e-mail verificado pelo Google. A role da API não recebe acesso à tabela; a
busca passa por uma função SECURITY DEFINER mínima, no mesmo padrão de
`parear_tela` (0005). Cadastro de gestor é operação administrativa
(scripts/criar_gestor.py), nunca pela API.

Revision ID: 0011
Revises: 0010
"""

from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

GESTOR_POR_EMAIL = """
CREATE OR REPLACE FUNCTION gestor_por_email(p_email TEXT)
RETURNS TABLE (gestor_id UUID, academia_id UUID, academia_nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT g.id, a.id, a.nome
      FROM gestores g JOIN academias a ON a.id = g.academia_id
     WHERE lower(g.email) = lower(p_email) AND g.ativo AND a.ativa
$$
"""


def upgrade() -> None:
    bind = op.get_bind()
    bind.exec_driver_sql(
        """
        CREATE TABLE gestores (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            academia_id UUID        NOT NULL REFERENCES academias(id) ON DELETE CASCADE,
            email       TEXT        NOT NULL,
            nome        TEXT,
            ativo       BOOLEAN     NOT NULL DEFAULT TRUE,
            criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    # Um e-mail gerencia uma academia: o token do gestor carrega um único tenant.
    bind.exec_driver_sql("CREATE UNIQUE INDEX uq_gestores_email ON gestores (lower(email))")
    bind.exec_driver_sql("REVOKE ALL ON gestores FROM treino_app")
    bind.exec_driver_sql(GESTOR_POR_EMAIL)
    bind.exec_driver_sql("REVOKE ALL ON FUNCTION gestor_por_email(TEXT) FROM PUBLIC")
    bind.exec_driver_sql("GRANT EXECUTE ON FUNCTION gestor_por_email(TEXT) TO treino_app")


def downgrade() -> None:
    bind = op.get_bind()
    bind.exec_driver_sql("DROP FUNCTION gestor_por_email(TEXT)")
    bind.exec_driver_sql("DROP TABLE gestores")

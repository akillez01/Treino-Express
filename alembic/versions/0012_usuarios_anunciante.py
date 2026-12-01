"""usuários do anunciante (login do painel do anunciante com Google)

Mesmo desenho de `gestores` (0011): a role da API não lê a tabela; o login
passa por uma função SECURITY DEFINER que só resolve e-mail -> anunciante.
Cadastro via scripts/criar_usuario_anunciante.py.

Revision ID: 0012
Revises: 0011
"""

from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

ANUNCIANTE_POR_EMAIL = """
CREATE OR REPLACE FUNCTION anunciante_por_email(p_email TEXT)
RETURNS TABLE (anunciante_id UUID, anunciante_nome TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT a.id, a.nome
      FROM usuarios_anunciante u JOIN anunciantes a ON a.id = u.anunciante_id
     WHERE lower(u.email) = lower(p_email) AND u.ativo AND a.ativo
$$
"""


def upgrade() -> None:
    bind = op.get_bind()
    bind.exec_driver_sql(
        """
        CREATE TABLE usuarios_anunciante (
            id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            anunciante_id UUID        NOT NULL REFERENCES anunciantes(id) ON DELETE CASCADE,
            email         TEXT        NOT NULL,
            nome          TEXT,
            ativo         BOOLEAN     NOT NULL DEFAULT TRUE,
            criado_em     TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    bind.exec_driver_sql(
        "CREATE UNIQUE INDEX uq_usuarios_anunciante_email ON usuarios_anunciante (lower(email))"
    )
    bind.exec_driver_sql("REVOKE ALL ON usuarios_anunciante FROM treino_app")
    bind.exec_driver_sql(ANUNCIANTE_POR_EMAIL)
    bind.exec_driver_sql("REVOKE ALL ON FUNCTION anunciante_por_email(TEXT) FROM PUBLIC")
    bind.exec_driver_sql("GRANT EXECUTE ON FUNCTION anunciante_por_email(TEXT) TO treino_app")


def downgrade() -> None:
    bind = op.get_bind()
    bind.exec_driver_sql("DROP FUNCTION anunciante_por_email(TEXT)")
    bind.exec_driver_sql("DROP TABLE usuarios_anunciante")

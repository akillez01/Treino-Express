"""fotos da biblioteca servidas pelo próprio app

A 0014 apontava as fotos dos exercícios importados para o CDN jsDelivr. Agora
elas estão em web/public/exercicios/bib/<fonte_id>-{0,1}.webp; aqui trocamos as
URLs no banco. Idempotente: só altera linhas que ainda apontam para fora.

Revision ID: 0015
Revises: 0014
"""

from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.get_bind().exec_driver_sql(
        """
        UPDATE exercicios
           SET imagens = ARRAY['/exercicios/bib/' || fonte_id || '-0.webp',
                               '/exercicios/bib/' || fonte_id || '-1.webp'],
               imagem_url = '/exercicios/bib/' || fonte_id || '-0.webp'
         WHERE NOT rapido AND fonte_id IS NOT NULL
           AND (imagem_url LIKE 'http%' OR imagens[1] LIKE 'http%')
        """
    )


def downgrade() -> None:
    op.get_bind().exec_driver_sql(
        """
        UPDATE exercicios
           SET imagens = ARRAY[
                   'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@'
                   || 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/' || fonte_id || '/0.jpg',
                   'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@'
                   || 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/' || fonte_id || '/1.jpg'],
               imagem_url = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@'
                   || 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/' || fonte_id || '/0.jpg'
         WHERE NOT rapido AND fonte_id IS NOT NULL AND imagem_url LIKE '/exercicios/bib/%'
        """
    )

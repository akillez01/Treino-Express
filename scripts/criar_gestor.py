"""Cadastra (ou reativa) o gestor de uma academia para o login do painel.

Usa a conexão administrativa (`migrations_database_url`): a role da API não
tem acesso à tabela `gestores`.

Uso:
    PYTHONPATH=. uv run python scripts/criar_gestor.py <email> <academia_id> ["Nome"]
"""

import asyncio
import sys
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings


async def criar(email: str, academia_id: uuid.UUID, nome: str | None) -> None:
    engine = create_async_engine(settings.migrations_database_url)
    try:
        async with engine.begin() as conn:
            academia = (
                await conn.execute(
                    text("SELECT nome FROM academias WHERE id = :id"), {"id": academia_id}
                )
            ).scalar_one_or_none()
            if academia is None:
                raise SystemExit(f"Academia {academia_id} não existe.")
            existente = (
                await conn.execute(
                    text("SELECT academia_id FROM gestores WHERE lower(email) = lower(:email)"),
                    {"email": email},
                )
            ).scalar_one_or_none()
            if existente is not None and existente != academia_id:
                raise SystemExit(f"{email} já é gestor de outra academia ({existente}).")
            await conn.execute(
                text(
                    """
                    INSERT INTO gestores (academia_id, email, nome)
                    VALUES (:academia_id, lower(:email), :nome)
                    ON CONFLICT ((lower(email))) DO UPDATE
                       SET ativo = TRUE, nome = COALESCE(EXCLUDED.nome, gestores.nome)
                    """
                ),
                {"academia_id": academia_id, "email": email.strip(), "nome": nome},
            )
        print(f"{email} agora é gestor de {academia}.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    asyncio.run(
        criar(sys.argv[1], uuid.UUID(sys.argv[2]), sys.argv[3] if len(sys.argv) == 4 else None)
    )

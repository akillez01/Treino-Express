"""Dá acesso ao painel do anunciante para um e-mail Google (ou reativa).

Usa a conexão administrativa (`migrations_database_url`): a role da API não
tem acesso à tabela `usuarios_anunciante`.

Uso:
    PYTHONPATH=. uv run python scripts/criar_usuario_anunciante.py <email> <anunciante_id> ["Nome"]
"""

import asyncio
import sys
import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings


async def criar(email: str, anunciante_id: uuid.UUID, nome: str | None) -> None:
    engine = create_async_engine(settings.migrations_database_url)
    try:
        async with engine.begin() as conn:
            anunciante = (
                await conn.execute(
                    text("SELECT nome FROM anunciantes WHERE id = :id"), {"id": anunciante_id}
                )
            ).scalar_one_or_none()
            if anunciante is None:
                raise SystemExit(f"Anunciante {anunciante_id} não existe.")
            existente = (
                await conn.execute(
                    text(
                        "SELECT anunciante_id FROM usuarios_anunciante "
                        "WHERE lower(email) = lower(:email)"
                    ),
                    {"email": email},
                )
            ).scalar_one_or_none()
            if existente is not None and existente != anunciante_id:
                raise SystemExit(f"{email} já tem acesso a outro anunciante ({existente}).")
            await conn.execute(
                text(
                    """
                    INSERT INTO usuarios_anunciante (anunciante_id, email, nome)
                    VALUES (:anunciante_id, lower(:email), :nome)
                    ON CONFLICT ((lower(email))) DO UPDATE
                       SET ativo = TRUE, nome = COALESCE(EXCLUDED.nome, usuarios_anunciante.nome)
                    """
                ),
                {"anunciante_id": anunciante_id, "email": email.strip(), "nome": nome},
            )
        print(f"{email} agora acessa o painel de {anunciante}.")
    finally:
        await engine.dispose()


if __name__ == "__main__":
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    asyncio.run(
        criar(sys.argv[1], uuid.UUID(sys.argv[2]), sys.argv[3] if len(sys.argv) == 4 else None)
    )

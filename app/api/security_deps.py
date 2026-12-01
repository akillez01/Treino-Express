"""Dependency de autenticação de baixo nível — só decodifica o JWT.

Fica separado de `app/api/deps.py` para evitar import circular: `app/db/tenant.py`
precisa de `get_current_user` para saber qual `academia_id` usar no `SET LOCAL`,
e `app/api/deps.py` depende de `app/db/tenant.py` para as dependencies por perfil
que também precisam de sessão de banco.
"""

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer

from app.core.security import InvalidTokenError, TokenPayload, decode_access_token

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token", auto_error=False)


_METODOS_LEITURA = {"GET", "HEAD", "OPTIONS"}


async def get_current_user(
    request: Request, token: str | None = Depends(oauth2_scheme)
) -> TokenPayload:
    if token is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token ausente")
    try:
        payload = decode_access_token(token)
    except InvalidTokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token inválido ou expirado") from exc
    # Demonstração de painel (gestor/anunciante) só lê: ninguém altera fichas,
    # campanhas ou dados reais a partir do link público de demo.
    if (
        payload.demo
        and payload.type in ("gestor", "anunciante")
        and request.method not in _METODOS_LEITURA
    ):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN, "Modo demonstração: só visualização, alterações desativadas."
        )
    return payload

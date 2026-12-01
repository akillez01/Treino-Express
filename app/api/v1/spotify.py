"""OAuth PKCE do Spotify para o player oficial no navegador."""

import re
from typing import Any
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.deps import get_current_aluno
from app.core.config import settings
from app.core.security import TokenPayload

router = APIRouter(prefix="/spotify", tags=["spotify"])

AUTHORIZE_URL = "https://accounts.spotify.com/authorize"
TOKEN_URL = "https://accounts.spotify.com/api/token"


class SpotifyConfigOut(BaseModel):
    client_id: str
    authorize_url: str
    redirect_uri: str
    scopes: str
    configured: bool
    connect_enabled: bool = False


class SpotifyTokenIn(BaseModel):
    code: str = Field(min_length=1, max_length=4096)
    code_verifier: str = Field(min_length=43, max_length=128)
    redirect_uri: str = Field(min_length=1, max_length=2048)


class SpotifyRefreshIn(BaseModel):
    refresh_token: str = Field(min_length=1, max_length=4096)


class SpotifyTokenOut(BaseModel):
    access_token: str
    refresh_token: str | None = None
    expires_in: int
    token_type: str


def _validate_redirect(redirect_uri: str) -> None:
    if redirect_uri != settings.spotify_redirect_uri:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="redirect_uri não corresponde ao configurado no servidor",
        )


def _spotify_error(response: httpx.Response, action: str) -> HTTPException:
    # O corpo pode conter dados que não devem ser refletidos em logs/respostas.
    if response.status_code in {400, 401}:
        return HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Spotify recusou {action}. Verifique o código e o redirect_uri.",
        )
    return HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Não foi possível concluir {action} com o Spotify.",
    )


def _token_response(body: Any) -> SpotifyTokenOut:
    if not isinstance(body, dict) or not isinstance(body.get("access_token"), str):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Resposta inválida do Spotify ao obter o token.",
        )
    expires_in = body.get("expires_in")
    if not isinstance(expires_in, int) or expires_in <= 0:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Resposta inválida do Spotify ao obter a validade do token.",
        )
    token_type = body.get("token_type")
    if not isinstance(token_type, str) or not token_type:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Resposta inválida do Spotify ao obter o tipo do token.",
        )
    refresh_token = body.get("refresh_token")
    return SpotifyTokenOut(
        access_token=body["access_token"],
        refresh_token=refresh_token if isinstance(refresh_token, str) else None,
        expires_in=expires_in,
        token_type=token_type,
    )


def _parse_token_response(response: httpx.Response) -> SpotifyTokenOut:
    try:
        body = response.json()
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Resposta inválida do Spotify ao obter o token.",
        ) from exc
    return _token_response(body)


@router.get("/config", response_model=SpotifyConfigOut)
async def spotify_config() -> SpotifyConfigOut:
    return SpotifyConfigOut(
        client_id=settings.spotify_client_id,
        authorize_url=AUTHORIZE_URL,
        redirect_uri=settings.spotify_redirect_uri,
        scopes=settings.spotify_scopes,
        configured=bool(settings.spotify_client_id and settings.spotify_redirect_uri),
        connect_enabled=settings.spotify_connect_enabled,
    )


@router.post("/token", response_model=SpotifyTokenOut)
async def spotify_token(body: SpotifyTokenIn) -> SpotifyTokenOut:
    _validate_redirect(body.redirect_uri)
    if not settings.spotify_client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Spotify não está configurado no servidor.",
        )
    try:
        async with httpx.AsyncClient(timeout=10) as http:
            response = await http.post(
                TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "code": body.code,
                    "redirect_uri": body.redirect_uri,
                    "client_id": settings.spotify_client_id,
                    "code_verifier": body.code_verifier,
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Não foi possível conectar ao Spotify para trocar o código.",
        ) from exc
    if response.status_code != 200:
        raise _spotify_error(response, "a autorização")
    return _parse_token_response(response)


@router.post("/refresh", response_model=SpotifyTokenOut)
async def spotify_refresh(body: SpotifyRefreshIn) -> SpotifyTokenOut:
    if not settings.spotify_client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Spotify não está configurado no servidor.",
        )
    try:
        async with httpx.AsyncClient(timeout=10) as http:
            response = await http.post(
                TOKEN_URL,
                data={
                    "grant_type": "refresh_token",
                    "refresh_token": body.refresh_token,
                    "client_id": settings.spotify_client_id,
                },
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Não foi possível conectar ao Spotify para renovar o token.",
        ) from exc
    if response.status_code != 200:
        raise _spotify_error(response, "a renovação do token")
    return _parse_token_response(response)


# ---------------------------------------------------------------- links curtos
# O app do Spotify no celular compartilha "spotify.link/xxxx". Seguimos os
# redirecionamentos só dentro dos domínios do Spotify até achar o link
# open.spotify.com/(track|playlist|album)/<id>. Exige aluno logado: não é um
# proxy aberto.
_HOSTS_LINK = {"spotify.link", "spotify.app.link", "open.spotify.com", "spoti.fi"}
_LINK_COMPLETO = re.compile(
    r"https://open\.spotify\.com/(?:intl-[a-z-]+/)?(track|playlist|album)/([A-Za-z0-9]{10,40})"
)


class LinkResolvidoOut(BaseModel):
    tipo: str
    id: str


@router.get("/resolver", response_model=LinkResolvidoOut)
async def resolver_link(
    url: str = Query(min_length=10, max_length=300),
    _: TokenPayload = Depends(get_current_aluno),
) -> LinkResolvidoOut:
    atual = url.strip()
    async with httpx.AsyncClient(timeout=6, follow_redirects=False) as http:
        for _ in range(5):
            if m := _LINK_COMPLETO.match(atual):
                return LinkResolvidoOut(tipo=m[1], id=m[2])
            alvo = urlsplit(atual)
            if alvo.scheme != "https" or alvo.hostname not in _HOSTS_LINK:
                break
            try:
                resposta = await http.get(atual, headers={"User-Agent": "Mozilla/5.0"})
            except httpx.HTTPError:
                break
            proximo = resposta.headers.get("location")
            if proximo:
                atual = str(httpx.URL(atual).join(proximo))
                continue
            # alguns links curtos respondem HTML com o destino no corpo
            if m := _LINK_COMPLETO.search(resposta.text[:200_000]):
                return LinkResolvidoOut(tipo=m[1], id=m[2])
            break
    raise HTTPException(
        status.HTTP_422_UNPROCESSABLE_ENTITY,
        "Não consegui abrir esse link. Copie o link da playlist, música ou álbum no Spotify.",
    )

"""Fichas de treino: montagem pelo professor (painel) e execução pelo aluno."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_aluno, get_current_gestor, get_tenant_db
from app.api.v1.aluno.treinos import treino_do_aluno
from app.core.security import TokenPayload
from app.schemas.ficha import AlunoBuscaOut, CatalogoExercicioOut, FichaIn, FichaOut, SerieIn
from app.schemas.treino import TreinoOut
from app.services import ficha_service

gestor_router = APIRouter(prefix="/academia", tags=["fichas"])
aluno_router = APIRouter(tags=["fichas"])


@gestor_router.get("/exercicios", response_model=list[CatalogoExercicioOut])
async def catalogo(
    q: str | None = Query(None, max_length=80),
    limite: int = Query(30, ge=1, le=60),
    db: AsyncSession = Depends(get_tenant_db),
    _: TokenPayload = Depends(get_current_gestor),
) -> list[CatalogoExercicioOut]:
    return await ficha_service.buscar_exercicios(db, q, limite)


@gestor_router.get("/fichas/alunos", response_model=list[AlunoBuscaOut])
async def alunos_para_ficha(
    q: str | None = Query(None, max_length=80),
    db: AsyncSession = Depends(get_tenant_db),
    _: TokenPayload = Depends(get_current_gestor),
) -> list[AlunoBuscaOut]:
    return await ficha_service.buscar_alunos(db, q)


@gestor_router.get("/alunos/{aluno_id}/ficha", response_model=FichaOut)
async def ficha_do_aluno(
    aluno_id: UUID,
    db: AsyncSession = Depends(get_tenant_db),
    _: TokenPayload = Depends(get_current_gestor),
) -> FichaOut:
    ficha = await ficha_service.obter_ficha(db, aluno_id)
    if ficha is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Este aluno ainda não tem ficha")
    return ficha


@gestor_router.put("/alunos/{aluno_id}/ficha", response_model=FichaOut)
async def salvar_ficha(
    aluno_id: UUID,
    body: FichaIn,
    db: AsyncSession = Depends(get_tenant_db),
    gestor: TokenPayload = Depends(get_current_gestor),
) -> FichaOut:
    return await ficha_service.salvar_ficha(
        db, academia_id=gestor.academia_id, aluno_id=aluno_id, dados=body
    )


@gestor_router.delete("/alunos/{aluno_id}/ficha", status_code=status.HTTP_204_NO_CONTENT)
async def excluir_ficha(
    aluno_id: UUID,
    db: AsyncSession = Depends(get_tenant_db),
    _: TokenPayload = Depends(get_current_gestor),
) -> Response:
    await ficha_service.excluir_ficha(db, aluno_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@aluno_router.get("/exercicios", response_model=list[CatalogoExercicioOut])
async def catalogo_aluno(
    q: str | None = Query(None, max_length=80),
    limite: int = Query(20, ge=1, le=40),
    db: AsyncSession = Depends(get_tenant_db),
    _: TokenPayload = Depends(get_current_aluno),
) -> list[CatalogoExercicioOut]:
    """Mesma busca do professor, para o aluno montar ou completar o treino."""
    return await ficha_service.buscar_exercicios(db, q, limite)


@aluno_router.get("/ficha", response_model=FichaOut | None)
async def minha_ficha(
    db: AsyncSession = Depends(get_tenant_db),
    aluno: TokenPayload = Depends(get_current_aluno),
) -> FichaOut | None:
    return await ficha_service.obter_ficha(db, aluno.aluno_id)


@aluno_router.post("/treinos/ficha/{divisao_id}", response_model=TreinoOut)
async def iniciar_divisao(
    divisao_id: UUID,
    db: AsyncSession = Depends(get_tenant_db),
    aluno: TokenPayload = Depends(get_current_aluno),
) -> TreinoOut:
    return await ficha_service.iniciar_divisao(
        db, academia_id=aluno.academia_id, aluno_id=aluno.aluno_id, divisao_id=divisao_id
    )


@aluno_router.post("/treinos/{treino_id}/exercicio/{ordem}/serie", response_model=TreinoOut)
async def registrar_serie(
    treino_id: UUID,
    ordem: int,
    body: SerieIn,
    db: AsyncSession = Depends(get_tenant_db),
    aluno: TokenPayload = Depends(get_current_aluno),
    _dono: UUID = Depends(treino_do_aluno),
) -> TreinoOut:
    return await ficha_service.registrar_serie(
        db,
        academia_id=aluno.academia_id,
        treino_id=treino_id,
        ordem=ordem,
        carga_kg=body.carga_kg,
        repeticoes=body.repeticoes,
    )

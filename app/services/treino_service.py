import re
from collections import Counter
from datetime import UTC
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exercicio import Exercicio
from app.models.ficha import FichaDivisao
from app.models.treino import Descanso, Treino, TreinoExercicio
from app.schemas.treino import (
    AjusteIn,
    AlternativaOut,
    ExercicioConcluidoOut,
    ExercicioOut,
    TreinoOut,
)
from app.services import progresso_service

DESCANSO_PADRAO_SEGUNDOS = 59


def calcular_qtd_exercicios(minutos: int) -> int:
    """clamp(round(minutos / 9), 3, 6) — docs/02-telas.md."""
    return min(max(round(minutos / 9), 3), 6)


_SERIES_TEMPO = re.compile(r"^\s*(\d+)\s*x\s*(\d+)\s*s", re.I)
_SERIES_REPS = re.compile(r"^\s*(\d+)\s*x\s*(\d+)", re.I)
_MINUTOS = re.compile(r"(\d+)\s*min", re.I)


def prescricao_padrao(ex: Exercicio) -> tuple[int | None, str | None, int | None]:
    """(séries, repetições, duração em s) a partir de `series_padrao` do catálogo,
    para o treino rápido e o montado rodarem série por série como a ficha."""
    texto = ex.series_padrao or ""
    if m := _SERIES_TEMPO.match(texto):
        return int(m[1]), None, int(m[2])
    if m := _SERIES_REPS.match(texto):
        return int(m[1]), m[2], None
    if m := _MINUTOS.search(texto):
        return None, None, int(m[1]) * 60
    if ex.tipo == "cardio":
        return None, None, 600
    return 3, "12", None


def _novo_item(treino_id: UUID, ex: Exercicio, ordem: int) -> TreinoExercicio:
    series, reps, duracao = prescricao_padrao(ex)
    return TreinoExercicio(
        treino_id=treino_id,
        exercicio_id=ex.id,
        ordem=ordem,
        series=ex.series_padrao,
        carga=ex.carga_sugerida,
        series_total=series,
        repeticoes=reps,
        duracao_s=duracao,
    )


async def garantir_dono(db: AsyncSession, treino_id: UUID, aluno_id: UUID | None) -> Treino:
    """O RLS isola a academia; aqui garantimos que o treino é deste aluno."""
    treino = await db.get(Treino, treino_id)
    if treino is None or treino.aluno_id != aluno_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Treino não encontrado")
    return treino


async def gerar_treino(
    db: AsyncSession, *, academia_id: UUID, aluno_id: UUID, minutos: int, foco: str
) -> TreinoOut:
    qtd = calcular_qtd_exercicios(minutos)

    result = await db.execute(
        select(Exercicio)
        .where(Exercicio.foco == foco, Exercicio.ativo.is_(True), Exercicio.rapido.is_(True))
        .order_by(Exercicio.ordem_preferencial)
        .limit(qtd)
    )
    exercicios_catalogo = list(result.scalars())
    if not exercicios_catalogo:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Nenhum exercício disponível para o foco '{foco}'",
        )

    treino = Treino(
        academia_id=academia_id, aluno_id=aluno_id, minutos_disponiveis=minutos, foco=foco
    )
    db.add(treino)
    await db.flush()  # popula treino.id sem commitar (commit é feito por get_tenant_db)

    for ordem, exercicio in enumerate(exercicios_catalogo, start=1):
        db.add(_novo_item(treino.id, exercicio, ordem))
    await db.flush()
    return await montar_treino(db, treino.id)


async def _exercicios_validos(db: AsyncSession, ids: list[UUID]) -> dict[UUID, Exercicio]:
    encontrados = {
        ex.id: ex
        for ex in (
            await db.execute(
                select(Exercicio).where(Exercicio.id.in_(ids), Exercicio.ativo.is_(True))
            )
        ).scalars()
    }
    if faltando := set(ids) - encontrados.keys():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Exercício não encontrado: {sorted(map(str, faltando))[0]}",
        )
    return encontrados


async def montar_treino_personalizado(
    db: AsyncSession, *, academia_id: UUID, aluno_id: UUID, exercicio_ids: list[UUID]
) -> TreinoOut:
    """Treino montado pelo próprio aluno, na ordem escolhida."""
    catalogo = await _exercicios_validos(db, exercicio_ids)
    escolhidos = [catalogo[i] for i in exercicio_ids]
    focos = Counter(ex.foco for ex in escolhidos if ex.foco != "cardio")
    minutos = 0
    for ex in escolhidos:
        series, _, duracao = prescricao_padrao(ex)
        minutos += (duracao or 600) / 60 if not series else series * (40 + 60) / 60
    treino = Treino(
        academia_id=academia_id,
        aluno_id=aluno_id,
        minutos_disponiveis=min(max(round(minutos), 15), 60),
        foco=focos.most_common(1)[0][0] if focos else "cardio",
    )
    db.add(treino)
    await db.flush()
    for ordem, ex in enumerate(escolhidos, start=1):
        db.add(_novo_item(treino.id, ex, ordem))
    await db.flush()
    return await montar_treino(db, treino.id)


async def adicionar_exercicio(
    db: AsyncSession, *, treino_id: UUID, exercicio_id: UUID
) -> TreinoOut:
    """Acrescenta um exercício ao fim de qualquer treino (rápido, montado ou da ficha)."""
    ex = (await _exercicios_validos(db, [exercicio_id]))[exercicio_id]
    ultima = (
        await db.execute(
            select(func.max(TreinoExercicio.ordem)).where(TreinoExercicio.treino_id == treino_id)
        )
    ).scalar_one_or_none()
    if (ultima or 0) >= 40:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Treino já tem exercícios demais")
    treino = await db.get(Treino, treino_id)
    item = _novo_item(treino_id, ex, (ultima or 0) + 1)
    if treino is not None and treino.concluido_em is not None:
        treino.concluido_em = None  # voltou a ter exercício pendente
    db.add(item)
    await db.flush()
    return await montar_treino(db, treino_id)


async def montar_treino(db: AsyncSession, treino_id: UUID) -> TreinoOut:
    treino = await db.get(Treino, treino_id)
    if treino is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Treino não encontrado")
    rows = (
        await db.execute(
            select(TreinoExercicio, Exercicio)
            .join(Exercicio, Exercicio.id == TreinoExercicio.exercicio_id)
            .where(TreinoExercicio.treino_id == treino_id)
            .order_by(TreinoExercicio.ordem)
        )
    ).all()
    exercicios = [
        ExercicioOut(
            ordem=te.ordem,
            nome=te.nome_exibicao or ex.nome,
            series=te.series,
            carga=te.carga,
            imagem_url=ex.imagem_url,
            descanso_segundos=te.descanso_segundos or ex.descanso_segundos,
            exercicio_id=ex.id,
            tipo=ex.tipo,
            imagens=ex.imagens or [],
            musculos=ex.musculos or [],
            instrucoes_en=ex.instrucoes_en or [],
            aparelho=te.aparelho,
            series_total=te.series_total,
            repeticoes=te.repeticoes,
            duracao_s=te.duracao_s,
            series_feitas=te.series_feitas,
            concluido=te.concluido_em is not None,
        )
        for te, ex in rows
    ]
    letra = None
    if treino.ficha_divisao_id is not None:
        letra = (
            await db.execute(
                select(FichaDivisao.letra).where(FichaDivisao.id == treino.ficha_divisao_id)
            )
        ).scalar_one_or_none()
    return TreinoOut(
        treino_id=treino.id,
        minutos=treino.minutos_disponiveis,
        foco=treino.foco,
        exercicios=exercicios,
        descanso_segundos=exercicios[0].descanso_segundos
        if exercicios
        else DESCANSO_PADRAO_SEGUNDOS,
        ficha_letra=letra,
        descanso_aparelhos_s=treino.descanso_aparelhos_s,
    )


async def _buscar_treino_exercicio(
    db: AsyncSession, treino_id: UUID, ordem: int
) -> TreinoExercicio:
    result = await db.execute(
        select(TreinoExercicio).where(
            TreinoExercicio.treino_id == treino_id, TreinoExercicio.ordem == ordem
        )
    )
    te = result.scalar_one_or_none()
    if te is None:
        # RLS garante que treinos de outra academia nunca aparecem aqui — 404 é a
        # resposta correta tanto para "não existe" quanto para "não é seu".
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Treino ou exercício não encontrado")
    return te


async def registrar_descanso(
    db: AsyncSession, *, academia_id: UUID, treino_id: UUID, ordem: int
) -> Descanso:
    te = await _buscar_treino_exercicio(db, treino_id, ordem)
    exercicio = await db.get(Exercicio, te.exercicio_id)
    duracao = te.descanso_segundos or (
        exercicio.descanso_segundos if exercicio else DESCANSO_PADRAO_SEGUNDOS
    )

    descanso = Descanso(
        academia_id=academia_id,
        treino_exercicio_id=te.id,
        duracao_segundos=duracao,
    )
    db.add(descanso)
    await db.flush()
    return descanso


async def concluir_exercicio(
    db: AsyncSession, *, treino_id: UUID, ordem: int
) -> ExercicioConcluidoOut:
    from datetime import datetime

    te = await _buscar_treino_exercicio(db, treino_id, ordem)
    te.concluido_em = datetime.now(UTC)
    await db.flush()

    # Próximo pendente depois deste; se não houver, o primeiro pendente antes
    # (o aluno pode ter pulado um aparelho ocupado). Sem pendentes, acabou.
    pendentes = list(
        (
            await db.execute(
                select(TreinoExercicio.ordem)
                .where(
                    TreinoExercicio.treino_id == treino_id,
                    TreinoExercicio.concluido_em.is_(None),
                )
                .order_by(TreinoExercicio.ordem)
            )
        ).scalars()
    )
    proximo_ordem = next((o for o in pendentes if o > ordem), pendentes[0] if pendentes else None)

    if proximo_ordem is None:
        treino = await db.get(Treino, treino_id)
        if treino is not None:
            treino.concluido_em = datetime.now(UTC)
            await db.flush()
            await progresso_service.gravar_volume(db, treino_id)

    return ExercicioConcluidoOut(
        ordem=ordem,
        concluido_em=te.concluido_em,
        proximo_ordem=proximo_ordem,
        treino_concluido=proximo_ordem is None,
    )


async def ajustar_exercicio(
    db: AsyncSession, *, treino_id: UUID, ordem: int, ajuste: AjusteIn
) -> TreinoOut:
    te = await _buscar_treino_exercicio(db, treino_id, ordem)
    if ajuste.series is not None:
        te.series = ajuste.series.strip()
    if ajuste.carga is not None:
        te.carga = ajuste.carga.strip() or None
    if ajuste.descanso_segundos is not None:
        if ajuste.aplicar_descanso_a_todos:
            await db.execute(
                update(TreinoExercicio)
                .where(TreinoExercicio.treino_id == treino_id)
                .values(descanso_segundos=ajuste.descanso_segundos)
            )
        else:
            te.descanso_segundos = ajuste.descanso_segundos
    await db.flush()
    return await montar_treino(db, treino_id)


async def alternativas(db: AsyncSession, *, treino_id: UUID, ordem: int) -> list[AlternativaOut]:
    """Exercícios do mesmo foco que ainda não estão neste treino."""
    await _buscar_treino_exercicio(db, treino_id, ordem)
    treino = await db.get(Treino, treino_id)
    no_treino = select(TreinoExercicio.exercicio_id).where(TreinoExercicio.treino_id == treino_id)
    rows = (
        await db.execute(
            select(Exercicio)
            .where(
                Exercicio.foco == treino.foco,
                Exercicio.ativo.is_(True),
                Exercicio.rapido.is_(True),
                Exercicio.id.not_in(no_treino),
            )
            .order_by(Exercicio.ordem_preferencial, Exercicio.nome)
        )
    ).scalars()
    return [
        AlternativaOut(
            exercicio_id=e.id,
            nome=e.nome,
            series=e.series_padrao,
            carga=e.carga_sugerida,
            imagem_url=e.imagem_url,
            descanso_segundos=e.descanso_segundos,
        )
        for e in rows
    ]


async def trocar_exercicio(
    db: AsyncSession, *, treino_id: UUID, ordem: int, exercicio_id: UUID
) -> TreinoOut:
    te = await _buscar_treino_exercicio(db, treino_id, ordem)
    treino = await db.get(Treino, treino_id)
    novo = await db.get(Exercicio, exercicio_id)  # RLS: só catálogo global ou da academia
    if novo is None or not novo.ativo or novo.foco != treino.foco:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY, "Exercício inválido para este foco"
        )
    repetido = await db.execute(
        select(TreinoExercicio.id).where(
            TreinoExercicio.treino_id == treino_id, TreinoExercicio.exercicio_id == exercicio_id
        )
    )
    if repetido.first() is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este exercício já está no treino")
    te.exercicio_id = novo.id
    te.series = novo.series_padrao
    te.carga = novo.carga_sugerida
    te.concluido_em = None
    # o exercício novo traz a própria prescrição; nome e aparelho da ficha não valem mais
    te.series_total, te.repeticoes, te.duracao_s = prescricao_padrao(novo)
    te.series_feitas = 0
    te.nome_exibicao = None
    te.aparelho = None
    if treino.ficha_divisao_id is None:
        te.descanso_segundos = None
    await db.flush()
    return await montar_treino(db, treino_id)


async def remover_exercicio(db: AsyncSession, *, treino_id: UUID, ordem: int) -> TreinoOut:
    te = await _buscar_treino_exercicio(db, treino_id, ordem)
    total = (
        await db.execute(
            select(func.count())
            .select_from(TreinoExercicio)
            .where(TreinoExercicio.treino_id == treino_id)
        )
    ).scalar()
    if (total or 0) <= 1:
        raise HTTPException(status.HTTP_409_CONFLICT, "O treino precisa ter ao menos um exercício")
    # descansos ligados a este exercício saem junto (ON DELETE CASCADE)
    await db.delete(te)
    await db.flush()
    return await montar_treino(db, treino_id)

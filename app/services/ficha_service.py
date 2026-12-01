"""Ficha de treino do professor: montagem no painel e execução série por série.

Todas as funções recebem a sessão tenant-scoped; o RLS garante que fichas,
divisões, itens e séries de outra academia nunca aparecem aqui.
"""

import math
import re
import unicodedata
from collections import Counter
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import case, delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.aluno import Aluno
from app.models.exercicio import Exercicio
from app.models.ficha import Ficha, FichaDivisao, FichaItem, TreinoSerie
from app.models.treino import Treino, TreinoExercicio
from app.schemas.ficha import (
    AlunoBuscaOut,
    CatalogoExercicioOut,
    FichaDivisaoOut,
    FichaIn,
    FichaItemOut,
    FichaOut,
)
from app.schemas.treino import TreinoOut
from app.services import treino_service

FUSO = ZoneInfo("America/Sao_Paulo")
_KG = re.compile(r"(\d+(?:[.,]\d+)?)\s*kg", re.I)


def normalizar(texto: str) -> str:
    """minúsculas e sem acento: o mesmo formato da coluna `exercicios.busca`."""
    texto = unicodedata.normalize("NFD", texto.lower())
    return "".join(c for c in texto if unicodedata.category(c) != "Mn")


def _radical(termo: str) -> str:
    """Corta a terminação para casar singular e plural: 'elevacao' acha 'elevacoes'."""
    if len(termo) >= 6:
        for sufixo in ("coes", "cao", "oes", "ao", "es", "s"):
            if termo.endswith(sufixo):
                return (
                    termo[: -len(sufixo)]
                    if sufixo not in ("coes", "cao")
                    else termo[: -len(sufixo)] + "c"
                )
    return termo


def _duracao(segundos: int) -> str:
    if segundos >= 60 and segundos % 60 == 0:
        return f"{segundos // 60} min"
    return f'{segundos}"'


def prescricao(series: int | None, repeticoes: str | None, duracao_s: int | None) -> str:
    """Texto curto como na ficha impressa: '4 × 15', '15 min', '4 × 30"'."""
    if series and duracao_s:
        return f"{series} × {_duracao(duracao_s)}"
    if duracao_s:
        return _duracao(duracao_s)
    if series and repeticoes:
        return f"{series} × {repeticoes}"
    if series:
        return f"{series} séries"
    return "Livre"


def _series_texto(series: int | None, repeticoes: str | None, duracao_s: int | None) -> str:
    """Formato de `treino_exercicios.series`, lido pelo progresso ('4x15')."""
    if series and repeticoes and repeticoes.strip().isdigit():
        return f"{series}x{repeticoes.strip()}"
    if series and duracao_s:
        return f"{series}x{duracao_s}s"
    return prescricao(series, repeticoes, duracao_s)


def _dia_hoje() -> int:
    """0 = domingo ... 6 = sábado, no fuso da academia."""
    return (datetime.now(FUSO).weekday() + 1) % 7


# ---------------------------------------------------------------- catálogo


async def buscar_exercicios(
    db: AsyncSession, q: str | None, limite: int = 30
) -> list[CatalogoExercicioOut]:
    """Busca por termos (abreviações valem: 'pux front' acha 'Puxada Frontal').
    Catálogo principal primeiro, depois a biblioteca importada."""
    termos = [t for t in re.split(r"[\s./\\°ºª-]+", normalizar(q or "")) if len(t) >= 2]
    termos = [
        _radical(t) for t in termos if t not in {"c", "com", "de", "do", "da", "na", "no", "em"}
    ][:6]
    consulta = select(Exercicio).where(Exercicio.ativo.is_(True))
    if termos:
        # Pontuação: cada termo que aparece soma 1. Basta metade dos termos
        # "fortes" (3+ letras): abreviações da ficha impressa como
        # "PUX. FRONT. C/ BA" ou "FLEXORA HORIZON" ainda encontram o exercício.
        busca = func.lower(Exercicio.busca)
        nome = func.translate(func.lower(Exercicio.nome), "áàâãéêíóôõúüç", "aaaaeeiooouuc")
        # termo no nome vale o dobro: desempata a favor do exercício "certo"
        acertos = [
            case((busca.like(f"%{t}%"), 1), else_=0)
            + (case((nome.like(f"%{t}%"), 2), else_=0) if len(t) >= 3 else 0)
            for t in termos
        ]
        pontos = sum(acertos[1:], acertos[0]) + case((Exercicio.rapido, 2), else_=0)
        fortes = [case((busca.like(f"%{t}%"), 1), else_=0) for t in termos if len(t) >= 3]
        if fortes:
            minimo = max(1, math.ceil(len(fortes) / 2))
            consulta = consulta.where(sum(fortes[1:], fortes[0]) >= minimo)
        else:
            consulta = consulta.where(pontos >= len(termos))
        consulta = consulta.order_by(pontos.desc())
    consulta = consulta.order_by(
        Exercicio.rapido.desc(), func.length(Exercicio.nome), Exercicio.nome
    ).limit(limite)
    vistos: set[str] = set()
    saida = []
    for ex in (await db.execute(consulta)).scalars():
        chave = normalizar(ex.nome)
        if chave in vistos:  # mesmo exercício cadastrado em dois focos
            continue
        vistos.add(chave)
        saida.append(
            CatalogoExercicioOut(
                id=ex.id,
                nome=ex.nome,
                nome_en=ex.nome_en if ex.nome_en != ex.nome else None,
                foco=ex.foco,
                tipo=ex.tipo,
                equipamento=ex.equipamento,
                musculos=ex.musculos or [],
                imagens=ex.imagens or ([ex.imagem_url] if ex.imagem_url else []),
                series_padrao=ex.series_padrao,
                principal=ex.rapido,
            )
        )
    return saida


async def buscar_alunos(db: AsyncSession, q: str | None, limite: int = 20) -> list[AlunoBuscaOut]:
    filtro = ""
    params: dict = {"limite": limite}
    if q and q.strip():
        filtro = "AND (a.nome ILIKE :q OR a.email ILIKE :q)"
        params["q"] = f"%{q.strip()}%"
    linhas = (
        await db.execute(
            text(
                f"""
                SELECT a.id, a.nome, a.email,
                       EXISTS (SELECT 1 FROM fichas f WHERE f.aluno_id = a.id) AS tem_ficha
                  FROM alunos a
                 WHERE a.cancelado_em IS NULL {filtro}
                 ORDER BY tem_ficha DESC, a.nome
                 LIMIT :limite
                """
            ),
            params,
        )
    ).all()
    return [
        AlunoBuscaOut(id=r.id, nome=r.nome, email=r.email, tem_ficha=r.tem_ficha) for r in linhas
    ]


# ---------------------------------------------------------------- ficha


async def obter_ficha(db: AsyncSession, aluno_id: UUID) -> FichaOut | None:
    ficha = (await db.execute(select(Ficha).where(Ficha.aluno_id == aluno_id))).scalar_one_or_none()
    if ficha is None:
        return None
    divisoes = list(
        (
            await db.execute(
                select(FichaDivisao)
                .where(FichaDivisao.ficha_id == ficha.id)
                .order_by(FichaDivisao.ordem)
            )
        ).scalars()
    )
    ids = [d.id for d in divisoes]
    itens = (
        (
            await db.execute(
                select(FichaItem, Exercicio)
                .join(Exercicio, Exercicio.id == FichaItem.exercicio_id)
                .where(FichaItem.divisao_id.in_(ids))
                .order_by(FichaItem.ordem)
            )
        ).all()
        if ids
        else []
    )
    ultimos = (
        dict(
            (
                await db.execute(
                    select(Treino.ficha_divisao_id, func.max(Treino.iniciado_em))
                    .where(Treino.aluno_id == aluno_id, Treino.ficha_divisao_id.in_(ids))
                    .group_by(Treino.ficha_divisao_id)
                )
            ).all()
        )
        if ids
        else {}
    )

    por_divisao: dict[UUID, list[FichaItemOut]] = {d.id: [] for d in divisoes}
    for item, ex in itens:
        por_divisao[item.divisao_id].append(
            FichaItemOut(
                id=item.id,
                ordem=item.ordem,
                exercicio_id=ex.id,
                exercicio_nome=ex.nome,
                nome=item.nome_exibicao or ex.nome,
                nome_exibicao=item.nome_exibicao,
                tipo=ex.tipo,
                imagens=ex.imagens or [],
                imagem_url=ex.imagem_url,
                musculos=ex.musculos or [],
                aparelho=item.aparelho,
                series=item.series,
                repeticoes=item.repeticoes,
                duracao_s=item.duracao_s,
                carga=item.carga,
                observacao=item.observacao,
                prescricao=prescricao(item.series, item.repeticoes, item.duracao_s),
            )
        )
    saida_divisoes = [
        FichaDivisaoOut(
            id=d.id,
            letra=d.letra,
            dias=list(d.dias or []),
            itens=por_divisao[d.id],
            ultimo_treino_em=ultimos.get(d.id),
        )
        for d in divisoes
    ]

    hoje = _dia_hoje()
    hoje_divisao = next((d.id for d in divisoes if hoje in (d.dias or [])), None)
    proxima = hoje_divisao
    if proxima is None and divisoes:
        # sem dia marcado para hoje: a divisão seguinte à última treinada
        feitas = [d for d in divisoes if d.id in ultimos]
        if feitas:
            ultima = max(feitas, key=lambda d: ultimos[d.id])
            proxima = divisoes[(divisoes.index(ultima) + 1) % len(divisoes)].id
        else:
            proxima = divisoes[0].id

    aluno_nome = (
        await db.execute(select(Aluno.nome).where(Aluno.id == aluno_id))
    ).scalar_one_or_none()
    return FichaOut(
        id=ficha.id,
        aluno_id=aluno_id,
        aluno_nome=aluno_nome,
        professor=ficha.professor,
        cref=ficha.cref,
        objetivo=ficha.objetivo,
        restricao=ficha.restricao,
        observacao=ficha.observacao,
        descanso_series_s=ficha.descanso_series_s,
        descanso_aparelhos_s=ficha.descanso_aparelhos_s,
        valida_ate=ficha.valida_ate,
        vencida=bool(ficha.valida_ate and ficha.valida_ate < datetime.now(FUSO).date()),
        atualizada_em=ficha.atualizada_em,
        divisoes=saida_divisoes,
        hoje_divisao_id=hoje_divisao,
        proxima_divisao_id=proxima,
    )


async def salvar_ficha(
    db: AsyncSession, *, academia_id: UUID, aluno_id: UUID, dados: FichaIn
) -> FichaOut:
    aluno = await db.get(Aluno, aluno_id)
    if aluno is None or aluno.cancelado_em is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Aluno não encontrado")

    ids_exercicios = {i.exercicio_id for d in dados.divisoes for i in d.itens}
    validos = set(
        (
            await db.execute(
                select(Exercicio.id).where(
                    Exercicio.id.in_(ids_exercicios), Exercicio.ativo.is_(True)
                )
            )
        ).scalars()
    )
    if faltando := ids_exercicios - validos:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_ENTITY,
            f"Exercício não encontrado no catálogo: {sorted(map(str, faltando))[0]}",
        )

    # Trava a ficha até o fim da transação: dois saves simultâneos (dois
    # professores, ou painel + script) não podem misturar divisões entre si.
    ficha = (
        await db.execute(select(Ficha).where(Ficha.aluno_id == aluno_id).with_for_update())
    ).scalar_one_or_none()
    cabecalho = dados.model_dump(exclude={"divisoes"})
    if ficha is None:
        ficha = Ficha(academia_id=academia_id, aluno_id=aluno_id, **cabecalho)
        db.add(ficha)
        await db.flush()
    else:
        for campo, valor in cabecalho.items():
            setattr(ficha, campo, valor)
        ficha.atualizada_em = datetime.now(UTC)

    # Divisões casam pela letra: o id se mantém e o histórico de treinos também.
    existentes = {
        d.letra: d
        for d in (
            await db.execute(select(FichaDivisao).where(FichaDivisao.ficha_id == ficha.id))
        ).scalars()
    }
    letras_novas = {d.letra for d in dados.divisoes}
    for letra, divisao in existentes.items():
        if letra not in letras_novas:
            await db.delete(divisao)
    await db.flush()

    for ordem, entrada in enumerate(dados.divisoes, start=1):
        divisao = existentes.get(entrada.letra)
        if divisao is None:
            divisao = FichaDivisao(
                academia_id=academia_id, ficha_id=ficha.id, letra=entrada.letra, ordem=ordem
            )
            db.add(divisao)
            await db.flush()
        divisao.ordem = ordem
        divisao.dias = entrada.dias
        await db.execute(delete(FichaItem).where(FichaItem.divisao_id == divisao.id))
        for n, item in enumerate(entrada.itens, start=1):
            db.add(
                FichaItem(
                    academia_id=academia_id, divisao_id=divisao.id, ordem=n, **item.model_dump()
                )
            )
    await db.flush()
    resultado = await obter_ficha(db, aluno_id)
    assert resultado is not None
    return resultado


async def excluir_ficha(db: AsyncSession, aluno_id: UUID) -> None:
    await db.execute(delete(Ficha).where(Ficha.aluno_id == aluno_id))


# ---------------------------------------------------------------- execução


def _estimar_minutos(itens: list[tuple[FichaItem, Exercicio]], descanso_series: int) -> int:
    total = 0
    for item, ex in itens:
        if ex.tipo == "cardio" or (item.duracao_s and not item.series):
            total += item.duracao_s or 600
        else:
            series = item.series or 3
            execucao = item.duracao_s or 40
            total += series * (execucao + descanso_series)
    return min(max(round(total / 60), 15), 60)


async def _ultima_carga(db: AsyncSession, aluno_id: UUID, exercicio_id: UUID) -> str | None:
    return (
        await db.execute(
            select(TreinoExercicio.carga)
            .join(Treino, Treino.id == TreinoExercicio.treino_id)
            .where(
                Treino.aluno_id == aluno_id,
                TreinoExercicio.exercicio_id == exercicio_id,
                TreinoExercicio.carga.op("~*")(r"[0-9] *kg"),
                TreinoExercicio.series_feitas > 0,
            )
            .order_by(Treino.iniciado_em.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def iniciar_divisao(
    db: AsyncSession, *, academia_id: UUID, aluno_id: UUID, divisao_id: UUID
) -> TreinoOut:
    linha = (
        await db.execute(
            select(FichaDivisao, Ficha)
            .join(Ficha, Ficha.id == FichaDivisao.ficha_id)
            .where(FichaDivisao.id == divisao_id)
        )
    ).first()
    if linha is None or linha[1].aluno_id != aluno_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Treino da ficha não encontrado")
    divisao, ficha = linha
    itens = (
        await db.execute(
            select(FichaItem, Exercicio)
            .join(Exercicio, Exercicio.id == FichaItem.exercicio_id)
            .where(FichaItem.divisao_id == divisao.id)
            .order_by(FichaItem.ordem)
        )
    ).all()
    if not itens:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Este treino não tem exercícios")

    focos = Counter(ex.foco for _, ex in itens if ex.foco != "cardio")
    treino = Treino(
        academia_id=academia_id,
        aluno_id=aluno_id,
        minutos_disponiveis=_estimar_minutos(itens, ficha.descanso_series_s),
        foco=focos.most_common(1)[0][0] if focos else "cardio",
        ficha_divisao_id=divisao.id,
        descanso_aparelhos_s=ficha.descanso_aparelhos_s,
    )
    db.add(treino)
    await db.flush()
    for ordem, (item, ex) in enumerate(itens, start=1):
        carga = item.carga or await _ultima_carga(db, aluno_id, ex.id)
        db.add(
            TreinoExercicio(
                treino_id=treino.id,
                exercicio_id=ex.id,
                ordem=ordem,
                series=_series_texto(item.series, item.repeticoes, item.duracao_s),
                carga=carga,
                descanso_segundos=max(ficha.descanso_series_s, 15),
                nome_exibicao=item.nome_exibicao,
                aparelho=item.aparelho,
                series_total=item.series,
                repeticoes=item.repeticoes,
                duracao_s=item.duracao_s,
            )
        )
    await db.flush()
    return await treino_service.montar_treino(db, treino.id)


def _fmt_kg(kg: float) -> str:
    return f"{Decimal(str(kg)).normalize():f}".replace(".", ",") + " kg"


async def registrar_serie(
    db: AsyncSession,
    *,
    academia_id: UUID,
    treino_id: UUID,
    ordem: int,
    carga_kg: float | None,
    repeticoes: int | None,
) -> TreinoOut:
    te = (
        await db.execute(
            select(TreinoExercicio).where(
                TreinoExercicio.treino_id == treino_id, TreinoExercicio.ordem == ordem
            )
        )
    ).scalar_one_or_none()
    if te is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Treino ou exercício não encontrado")
    if te.series_total and te.series_feitas >= te.series_total:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Todas as séries deste exercício já foram feitas"
        )

    te.series_feitas += 1
    db.add(
        TreinoSerie(
            academia_id=academia_id,
            treino_exercicio_id=te.id,
            numero=te.series_feitas,
            carga_kg=Decimal(str(carga_kg)) if carga_kg is not None else None,
            repeticoes=repeticoes,
        )
    )
    if carga_kg is not None:
        # a carga do exercício alimenta progresso e recordes: guarda a maior usada
        atual = _KG.search(te.carga or "")
        atual_kg = float(atual.group(1).replace(",", ".")) if atual else None
        if atual_kg is None or carga_kg >= atual_kg or te.series_feitas == 1:
            te.carga = _fmt_kg(carga_kg)
    await db.flush()
    return await treino_service.montar_treino(db, treino_id)

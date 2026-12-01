"""Ficha de treino prescrita pelo professor (migration 0013)."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ForeignKey, Integer, Numeric, SmallInteger, Text, text
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )


def _academia() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True), ForeignKey("academias.id", ondelete="CASCADE"), nullable=False
    )


class Ficha(Base):
    __tablename__ = "fichas"

    id: Mapped[uuid.UUID] = _id()
    academia_id: Mapped[uuid.UUID] = _academia()
    aluno_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("alunos.id", ondelete="CASCADE"), nullable=False
    )
    professor: Mapped[str | None] = mapped_column(Text)
    cref: Mapped[str | None] = mapped_column(Text)
    objetivo: Mapped[str | None] = mapped_column(Text)
    restricao: Mapped[str | None] = mapped_column(Text)
    observacao: Mapped[str | None] = mapped_column(Text)
    descanso_series_s: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default=text("60")
    )
    descanso_aparelhos_s: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, server_default=text("90")
    )
    valida_ate: Mapped[date | None] = mapped_column()
    criada_em: Mapped[datetime] = mapped_column(server_default=text("now()"))
    atualizada_em: Mapped[datetime] = mapped_column(server_default=text("now()"))


class FichaDivisao(Base):
    __tablename__ = "ficha_divisoes"

    id: Mapped[uuid.UUID] = _id()
    academia_id: Mapped[uuid.UUID] = _academia()
    ficha_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("fichas.id", ondelete="CASCADE"), nullable=False
    )
    letra: Mapped[str] = mapped_column(Text, nullable=False)
    ordem: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    dias: Mapped[list[int]] = mapped_column(
        ARRAY(SmallInteger), nullable=False, server_default=text("'{}'")
    )


class FichaItem(Base):
    __tablename__ = "ficha_itens"

    id: Mapped[uuid.UUID] = _id()
    academia_id: Mapped[uuid.UUID] = _academia()
    divisao_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ficha_divisoes.id", ondelete="CASCADE"), nullable=False
    )
    ordem: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    exercicio_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("exercicios.id", ondelete="RESTRICT"), nullable=False
    )
    nome_exibicao: Mapped[str | None] = mapped_column(Text)
    aparelho: Mapped[str | None] = mapped_column(Text)
    series: Mapped[int | None] = mapped_column(SmallInteger)
    repeticoes: Mapped[str | None] = mapped_column(Text)
    duracao_s: Mapped[int | None] = mapped_column(Integer)
    carga: Mapped[str | None] = mapped_column(Text)
    observacao: Mapped[str | None] = mapped_column(Text)


class TreinoSerie(Base):
    __tablename__ = "treino_series"

    id: Mapped[uuid.UUID] = _id()
    academia_id: Mapped[uuid.UUID] = _academia()
    treino_exercicio_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("treino_exercicios.id", ondelete="CASCADE"), nullable=False
    )
    numero: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    carga_kg: Mapped[Decimal | None] = mapped_column(Numeric(6, 1))
    repeticoes: Mapped[int | None] = mapped_column(SmallInteger)
    concluida_em: Mapped[datetime] = mapped_column(server_default=text("now()"))

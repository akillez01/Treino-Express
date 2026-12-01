from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


class CatalogoExercicioOut(BaseModel):
    id: UUID
    nome: str
    nome_en: str | None = None
    foco: str
    tipo: str
    equipamento: str | None = None
    musculos: list[str] = []
    imagens: list[str] = []
    series_padrao: str
    principal: bool


class FichaItemIn(BaseModel):
    exercicio_id: UUID
    nome_exibicao: str | None = Field(None, max_length=80)
    aparelho: str | None = Field(None, max_length=12)
    series: int | None = Field(None, ge=1, le=20)
    repeticoes: str | None = Field(None, max_length=20)
    duracao_s: int | None = Field(None, ge=5, le=7200)
    carga: str | None = Field(None, max_length=40)
    observacao: str | None = Field(None, max_length=200)

    @field_validator("nome_exibicao", "aparelho", "repeticoes", "carga", "observacao")
    @classmethod
    def _limpar(cls, v: str | None) -> str | None:
        v = (v or "").strip()
        return v or None


class FichaDivisaoIn(BaseModel):
    letra: str = Field(pattern=r"^[A-Z]$")
    dias: list[int] = Field(default_factory=list)
    itens: list[FichaItemIn] = Field(min_length=1, max_length=30)

    @field_validator("dias")
    @classmethod
    def _dias(cls, v: list[int]) -> list[int]:
        if any(d < 0 or d > 6 for d in v):
            raise ValueError("dias vão de 0 (domingo) a 6 (sábado)")
        return sorted(set(v))


class FichaIn(BaseModel):
    professor: str | None = Field(None, max_length=120)
    cref: str | None = Field(None, max_length=40)
    objetivo: str | None = Field(None, max_length=120)
    restricao: str | None = Field(None, max_length=200)
    observacao: str | None = Field(None, max_length=300)
    descanso_series_s: int = Field(60, ge=0, le=600)
    descanso_aparelhos_s: int = Field(90, ge=0, le=900)
    valida_ate: date | None = None
    divisoes: list[FichaDivisaoIn] = Field(min_length=1, max_length=7)

    @model_validator(mode="after")
    def _letras_e_dias(self) -> "FichaIn":
        letras = [d.letra for d in self.divisoes]
        if len(set(letras)) != len(letras):
            raise ValueError("cada divisão precisa de uma letra diferente")
        dias = [dia for d in self.divisoes for dia in d.dias]
        if len(set(dias)) != len(dias):
            raise ValueError("um mesmo dia da semana não pode ter duas divisões")
        return self


class FichaItemOut(BaseModel):
    id: UUID
    ordem: int
    exercicio_id: UUID
    exercicio_nome: str
    nome: str
    nome_exibicao: str | None = None
    tipo: str
    imagens: list[str] = []
    imagem_url: str | None = None
    musculos: list[str] = []
    aparelho: str | None = None
    series: int | None = None
    repeticoes: str | None = None
    duracao_s: int | None = None
    carga: str | None = None
    observacao: str | None = None
    prescricao: str


class FichaDivisaoOut(BaseModel):
    id: UUID
    letra: str
    dias: list[int]
    itens: list[FichaItemOut]
    ultimo_treino_em: datetime | None = None


class FichaOut(BaseModel):
    id: UUID
    aluno_id: UUID
    aluno_nome: str | None = None
    professor: str | None = None
    cref: str | None = None
    objetivo: str | None = None
    restricao: str | None = None
    observacao: str | None = None
    descanso_series_s: int
    descanso_aparelhos_s: int
    valida_ate: date | None = None
    vencida: bool = False
    atualizada_em: datetime
    divisoes: list[FichaDivisaoOut]
    # divisão marcada para o dia de hoje (se houver) e a sugerida para treinar agora
    hoje_divisao_id: UUID | None = None
    proxima_divisao_id: UUID | None = None


class AlunoBuscaOut(BaseModel):
    id: UUID
    nome: str
    email: str
    tem_ficha: bool


class SerieIn(BaseModel):
    carga_kg: float | None = Field(None, ge=0, le=1000)
    repeticoes: int | None = Field(None, ge=0, le=500)

"use client";

/* eslint-disable @next/next/no-img-element -- fotos da biblioteca vêm de CDN externa */
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import s from "@/app/_components/panel.module.css";
import {
  ApiError,
  DIAS_SEMANA,
  alunosParaFicha,
  buscarExercicios,
  excluirFicha,
  fichaDoAluno,
  salvarFicha,
  type AlunoBusca,
  type CatalogoExercicio,
  type Ficha,
  type FichaIn,
  type TipoExercicio,
} from "@/lib/api";
import { capaExercicio } from "@/lib/exercicioGuia";
import { cx, initials } from "@/lib/format";
import f from "./fichas.module.css";

type ExercicioRef = { id: string; nome: string; tipo: TipoExercicio; imagens: string[]; imagem_url: string | null };
type ItemEd = {
  chave: string;
  exercicio: ExercicioRef;
  nome_exibicao: string;
  aparelho: string;
  series: string;
  repeticoes: string;
  duracao: string; // minutos para cardio, segundos para isometria
  carga: string;
  observacao: string;
};
type DivisaoEd = { letra: string; dias: number[]; itens: ItemEd[] };
type FichaEd = {
  professor: string;
  cref: string;
  objetivo: string;
  restricao: string;
  observacao: string;
  descanso_series_s: string;
  descanso_aparelhos_s: string;
  valida_ate: string;
  divisoes: DivisaoEd[];
};

const LETRAS = "ABCDEFG";
let seq = 0;
const novaChave = () => `i${++seq}`;

const fichaVazia = (): FichaEd => ({
  professor: "",
  cref: "",
  objetivo: "",
  restricao: "",
  observacao: "",
  descanso_series_s: "60",
  descanso_aparelhos_s: "90",
  valida_ate: "",
  divisoes: [{ letra: "A", dias: [], itens: [] }],
});

function daApi(ficha: Ficha): FichaEd {
  return {
    professor: ficha.professor ?? "",
    cref: ficha.cref ?? "",
    objetivo: ficha.objetivo ?? "",
    restricao: ficha.restricao ?? "",
    observacao: ficha.observacao ?? "",
    descanso_series_s: String(ficha.descanso_series_s),
    descanso_aparelhos_s: String(ficha.descanso_aparelhos_s),
    valida_ate: ficha.valida_ate ?? "",
    divisoes: ficha.divisoes.map((d) => ({
      letra: d.letra,
      dias: d.dias,
      itens: d.itens.map((i) => ({
        chave: novaChave(),
        exercicio: { id: i.exercicio_id, nome: i.exercicio_nome, tipo: i.tipo, imagens: i.imagens, imagem_url: i.imagem_url },
        nome_exibicao: i.nome_exibicao ?? "",
        aparelho: i.aparelho ?? "",
        series: i.series ? String(i.series) : "",
        repeticoes: i.repeticoes ?? "",
        duracao: i.duracao_s ? String(i.tipo === "cardio" ? Math.round(i.duracao_s / 60) : i.duracao_s) : "",
        carga: i.carga ?? "",
        observacao: i.observacao ?? "",
      })),
    })),
  };
}

const num = (v: string) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const txt = (v: string) => v.trim() || null;

function paraApi(ed: FichaEd): FichaIn {
  return {
    professor: txt(ed.professor),
    cref: txt(ed.cref),
    objetivo: txt(ed.objetivo),
    restricao: txt(ed.restricao),
    observacao: txt(ed.observacao),
    descanso_series_s: num(ed.descanso_series_s) ?? 0,
    descanso_aparelhos_s: num(ed.descanso_aparelhos_s) ?? 0,
    valida_ate: ed.valida_ate || null,
    divisoes: ed.divisoes.map((d) => ({
      letra: d.letra,
      dias: d.dias,
      itens: d.itens.map((i) => {
        const dur = num(i.duracao);
        return {
          exercicio_id: i.exercicio.id,
          nome_exibicao: txt(i.nome_exibicao),
          aparelho: txt(i.aparelho),
          series: i.exercicio.tipo === "cardio" ? null : num(i.series),
          repeticoes: i.exercicio.tipo === "forca" ? txt(i.repeticoes) : null,
          duracao_s: dur === null ? null : i.exercicio.tipo === "cardio" ? dur * 60 : i.exercicio.tipo === "isometria" ? dur : null,
          carga: txt(i.carga),
          observacao: txt(i.observacao),
        };
      }),
    })),
  };
}

function itemDoCatalogo(e: CatalogoExercicio): ItemEd {
  const padrao = /^(\d+)\s*x\s*(\d+)/i.exec(e.series_padrao);
  return {
    chave: novaChave(),
    exercicio: { id: e.id, nome: e.nome, tipo: e.tipo, imagens: e.imagens, imagem_url: e.imagens[0] ?? null },
    nome_exibicao: "",
    aparelho: "",
    series: e.tipo === "cardio" ? "" : padrao?.[1] ?? "3",
    repeticoes: e.tipo === "forca" ? padrao?.[2] ?? "12" : "",
    duracao: e.tipo === "cardio" ? "10" : e.tipo === "isometria" ? "30" : "",
    carga: "",
    observacao: "",
  };
}

// ------------------------------------------------------------------ página

export default function FichasPage() {
  return (
    <Suspense>
      <Fichas />
    </Suspense>
  );
}

function Fichas() {
  const params = useSearchParams();
  const [aluno, setAluno] = useState<AlunoBusca | null>(null);
  const inicial = params.get("aluno");

  return (
    <>
      <div className={s.headRow}>
        <div>
          <h1 className={s.h1}>Fichas de treino</h1>
          <div className={s.sub}>Monte o treino semanal de cada aluno. Ele aparece no app do aluno na hora.</div>
        </div>
      </div>
      <div className={f.layout}>
        <ListaAlunos selecionado={aluno?.id ?? inicial} onEscolher={setAluno} />
        {aluno ? (
          <Editor key={aluno.id} aluno={aluno} onSalvo={(tem) => setAluno((a) => (a ? { ...a, tem_ficha: tem } : a))} />
        ) : (
          <div className={cx(s.card, f.vazio)}>Escolha um aluno à esquerda para ver ou montar a ficha.</div>
        )}
      </div>
    </>
  );
}

function ListaAlunos({ selecionado, onEscolher }: { selecionado: string | null; onEscolher: (a: AlunoBusca) => void }) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<AlunoBusca[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const escolheuInicial = useRef(false);

  useEffect(() => {
    let vivo = true;
    const t = setTimeout(() => {
      alunosParaFicha(q)
        .then((r) => {
          if (!vivo) return;
          setLista(r);
          setErro(null);
          const alvo = !escolheuInicial.current && selecionado ? r.find((a) => a.id === selecionado) : null;
          if (alvo) {
            escolheuInicial.current = true;
            onEscolher(alvo);
          }
        })
        .catch((e) => vivo && setErro(e instanceof Error ? e.message : "Falha ao buscar alunos"));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- busca só reage ao texto digitado
  }, [q]);

  return (
    <aside className={cx(s.card, f.lista)}>
      <input
        className={f.input}
        type="search"
        placeholder="Buscar aluno por nome ou e-mail"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Buscar aluno"
      />
      {erro && <p className={f.erro}>{erro}</p>}
      <ul className={f.alunos}>
        {lista?.map((a) => (
          <li key={a.id}>
            <button type="button" className={cx(f.aluno, a.id === selecionado && f.alunoOn)} onClick={() => onEscolher(a)}>
              <span className={s.av}>{initials(a.nome)}</span>
              <span className={f.alunoTxt}>
                <b>{a.nome}</b>
                <small>{a.email}</small>
              </span>
              {a.tem_ficha && <span className={f.tag}>ficha</span>}
            </button>
          </li>
        ))}
        {lista && lista.length === 0 && <li className={f.nada}>Nenhum aluno encontrado.</li>}
      </ul>
    </aside>
  );
}

function Editor({ aluno, onSalvo }: { aluno: AlunoBusca; onSalvo: (temFicha: boolean) => void }) {
  const [ed, setEd] = useState<FichaEd | null>(null);
  const [existe, setExiste] = useState(false);
  const [aba, setAba] = useState(0);
  const [estado, setEstado] = useState<{ tipo: "ok" | "erro"; msg: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [sujo, setSujo] = useState(false);

  useEffect(() => {
    let vivo = true;
    fichaDoAluno(aluno.id)
      .then((ficha) => {
        if (!vivo) return;
        setExiste(Boolean(ficha));
        setEd(ficha ? daApi(ficha) : fichaVazia());
      })
      .catch((e) => vivo && setEstado({ tipo: "erro", msg: e instanceof Error ? e.message : "Falha ao carregar" }));
    return () => {
      vivo = false;
    };
  }, [aluno.id]);

  const mudar = useCallback((fn: (f: FichaEd) => FichaEd) => {
    setEd((atual) => (atual ? fn(atual) : atual));
    setSujo(true);
    setEstado(null);
  }, []);

  if (!ed) return <div className={cx(s.card, f.vazio)}>{estado?.msg ?? "Carregando ficha…"}</div>;

  const divisao = ed.divisoes[Math.min(aba, ed.divisoes.length - 1)];
  const diasOcupados = new Map<number, string>();
  ed.divisoes.forEach((d) => d.dias.forEach((dia) => diasOcupados.set(dia, d.letra)));
  const podeSalvar = ed.divisoes.every((d) => d.itens.length > 0);

  async function salvar() {
    if (!ed) return;
    setSalvando(true);
    setEstado(null);
    try {
      const salva = await salvarFicha(aluno.id, paraApi(ed));
      setEd(daApi(salva));
      setExiste(true);
      setSujo(false);
      onSalvo(true);
      setEstado({ tipo: "ok", msg: "Ficha salva. O aluno já vê o treino no app." });
    } catch (e) {
      const msg = e instanceof ApiError || e instanceof Error ? e.message : "Falha ao salvar";
      setEstado({ tipo: "erro", msg });
    } finally {
      setSalvando(false);
    }
  }

  async function apagar() {
    if (!existe) return;
    setSalvando(true);
    try {
      await excluirFicha(aluno.id);
      setEd(fichaVazia());
      setExiste(false);
      setSujo(false);
      setAba(0);
      onSalvo(false);
      setEstado({ tipo: "ok", msg: "Ficha removida." });
    } catch (e) {
      setEstado({ tipo: "erro", msg: e instanceof Error ? e.message : "Falha ao remover" });
    } finally {
      setSalvando(false);
    }
  }

  const setDiv = (fn: (d: DivisaoEd) => DivisaoEd) =>
    mudar((f0) => ({ ...f0, divisoes: f0.divisoes.map((d, n) => (n === aba ? fn(d) : d)) }));

  return (
    <section className={f.editor}>
      <div className={cx(s.card, f.cabecalho)}>
        <div className={f.alunoTopo}>
          <span className={s.av}>{initials(aluno.nome)}</span>
          <div>
            <h2 className={f.h2}>{aluno.nome}</h2>
            <small className={f.muted}>{existe ? "Ficha cadastrada" : "Sem ficha ainda: monte abaixo"}</small>
          </div>
        </div>
        <div className={f.campos}>
          <Campo rotulo="Professor" valor={ed.professor} onChange={(v) => mudar((x) => ({ ...x, professor: v }))} />
          <Campo rotulo="CREF" valor={ed.cref} onChange={(v) => mudar((x) => ({ ...x, cref: v }))} />
          <Campo rotulo="Objetivo" valor={ed.objetivo} onChange={(v) => mudar((x) => ({ ...x, objetivo: v }))} placeholder="Qualidade de vida" />
          <Campo rotulo="Restrição" valor={ed.restricao} onChange={(v) => mudar((x) => ({ ...x, restricao: v }))} placeholder="Nenhuma" />
          <Campo rotulo="Validade" tipo="date" valor={ed.valida_ate} onChange={(v) => mudar((x) => ({ ...x, valida_ate: v }))} />
          <Campo rotulo="Descanso entre séries (s)" tipo="number" valor={ed.descanso_series_s} onChange={(v) => mudar((x) => ({ ...x, descanso_series_s: v }))} />
          <Campo rotulo="Descanso entre aparelhos (s)" tipo="number" valor={ed.descanso_aparelhos_s} onChange={(v) => mudar((x) => ({ ...x, descanso_aparelhos_s: v }))} />
          <Campo rotulo="Observação" valor={ed.observacao} onChange={(v) => mudar((x) => ({ ...x, observacao: v }))} placeholder="Bom treino" largo />
        </div>
      </div>

      <div className={cx(s.card, f.semana)} aria-label="Semana do aluno">
        {DIAS_SEMANA.map((nome, dia) => (
          <div key={nome} className={cx(f.diaSemana, diasOcupados.has(dia) && f.diaComTreino)}>
            <small>{nome}</small>
            <b>{diasOcupados.get(dia) ?? "–"}</b>
          </div>
        ))}
      </div>

      <div className={s.card}>
        <div className={f.abas} role="tablist" aria-label="Treinos da ficha">
          {ed.divisoes.map((d, n) => (
            <button key={d.letra} role="tab" aria-selected={n === aba} className={cx(f.aba, n === aba && f.abaOn)} onClick={() => setAba(n)}>
              Treino {d.letra}
              <span>{d.itens.length}</span>
            </button>
          ))}
          {ed.divisoes.length < LETRAS.length && (
            <button
              className={f.abaNova}
              onClick={() => {
                mudar((x) => ({ ...x, divisoes: [...x.divisoes, { letra: LETRAS[x.divisoes.length], dias: [], itens: [] }] }));
                setAba(ed.divisoes.length);
              }}
            >
              + Treino {LETRAS[ed.divisoes.length]}
            </button>
          )}
        </div>

        <div className={f.diasLinha}>
          <span className={f.muted}>Dias do Treino {divisao.letra}:</span>
          {DIAS_SEMANA.map((nome, dia) => {
            const dono = diasOcupados.get(dia);
            const meu = divisao.dias.includes(dia);
            return (
              <button
                key={nome}
                type="button"
                aria-pressed={meu}
                disabled={Boolean(dono && !meu)}
                title={dono && !meu ? `Já é dia do Treino ${dono}` : undefined}
                className={cx(f.dia, meu && f.diaOn)}
                onClick={() => setDiv((d) => ({ ...d, dias: meu ? d.dias.filter((x) => x !== dia) : [...d.dias, dia].sort() }))}
              >
                {nome}
              </button>
            );
          })}
          {ed.divisoes.length > 1 && (
            <button
              type="button"
              className={f.removerDivisao}
              onClick={() => {
                mudar((x) => ({
                  ...x,
                  divisoes: x.divisoes.filter((_, n) => n !== aba).map((d, n) => ({ ...d, letra: LETRAS[n] })),
                }));
                setAba(0);
              }}
            >
              Remover Treino {divisao.letra}
            </button>
          )}
        </div>

        <ol className={f.itens}>
          {divisao.itens.map((item, n) => (
            <ItemLinha
              key={item.chave}
              item={item}
              numero={n + 1}
              primeiro={n === 0}
              ultimo={n === divisao.itens.length - 1}
              onChange={(novo) => setDiv((d) => ({ ...d, itens: d.itens.map((i) => (i.chave === item.chave ? novo : i)) }))}
              onMover={(delta) =>
                setDiv((d) => {
                  const itens = [...d.itens];
                  const [x] = itens.splice(n, 1);
                  itens.splice(n + delta, 0, x);
                  return { ...d, itens };
                })
              }
              onRemover={() => setDiv((d) => ({ ...d, itens: d.itens.filter((i) => i.chave !== item.chave) }))}
            />
          ))}
        </ol>
        {divisao.itens.length === 0 && <p className={f.semItens}>Nenhum exercício no Treino {divisao.letra} ainda.</p>}

        <BuscaExercicio onEscolher={(e) => setDiv((d) => ({ ...d, itens: [...d.itens, itemDoCatalogo(e)] }))} />
      </div>

      <div className={f.rodape}>
        {estado && <p className={estado.tipo === "ok" ? f.ok : f.erro} role="status">{estado.msg}</p>}
        <div className={f.rodapeBotoes}>
          {existe && (
            <button className={s.btnGhost} disabled={salvando} onClick={apagar}>
              Remover ficha
            </button>
          )}
          <button className={s.btnPrimary} disabled={salvando || !podeSalvar || (!sujo && existe)} onClick={salvar}>
            {salvando ? "Salvando…" : existe ? "Salvar alterações" : "Salvar ficha"}
          </button>
        </div>
        {!podeSalvar && <small className={f.muted}>Cada treino precisa de pelo menos um exercício.</small>}
      </div>
    </section>
  );
}

function Campo({
  rotulo,
  valor,
  onChange,
  tipo = "text",
  placeholder,
  largo,
}: {
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
  tipo?: string;
  placeholder?: string;
  largo?: boolean;
}) {
  return (
    <label className={cx(f.campo, largo && f.campoLargo)}>
      <span>{rotulo}</span>
      <input className={f.input} type={tipo} value={valor} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} min={tipo === "number" ? 0 : undefined} />
    </label>
  );
}

function ItemLinha({
  item,
  numero,
  primeiro,
  ultimo,
  onChange,
  onMover,
  onRemover,
}: {
  item: ItemEd;
  numero: number;
  primeiro: boolean;
  ultimo: boolean;
  onChange: (i: ItemEd) => void;
  onMover: (delta: number) => void;
  onRemover: () => void;
}) {
  const tipo = item.exercicio.tipo;
  const capa = capaExercicio(item.exercicio.imagem_url, item.exercicio.imagens);
  const set = (campo: keyof ItemEd) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...item, [campo]: e.target.value });
  return (
    <li className={f.item}>
      <span className={f.itemNum}>{numero}</span>
      <span className={f.itemFoto}>{capa ? <img src={capa} alt="" /> : null}</span>
      <div className={f.itemCorpo}>
        <div className={f.itemTopo}>
          <label className={f.mini}>
            <span>Aparelho</span>
            <input className={f.input} value={item.aparelho} onChange={set("aparelho")} placeholder="nº" maxLength={12} />
          </label>
          <label className={f.nomeCampo}>
            <span>
              Nome na ficha <em className={f.muted}>· {item.exercicio.nome}</em>
            </span>
            <input className={f.input} value={item.nome_exibicao} onChange={set("nome_exibicao")} placeholder={item.exercicio.nome} maxLength={80} />
          </label>
        </div>
        <div className={f.itemPrescricao}>
          {tipo !== "cardio" && (
            <label className={f.mini}>
              <span>Séries</span>
              <input className={f.input} type="number" min={1} max={20} value={item.series} onChange={set("series")} />
            </label>
          )}
          {tipo === "forca" && (
            <label className={f.mini}>
              <span>Repetições</span>
              <input className={f.input} value={item.repeticoes} onChange={set("repeticoes")} placeholder="15" maxLength={20} />
            </label>
          )}
          {tipo !== "forca" && (
            <label className={f.mini}>
              <span>{tipo === "cardio" ? "Minutos" : "Segundos"}</span>
              <input className={f.input} type="number" min={1} value={item.duracao} onChange={set("duracao")} />
            </label>
          )}
          <label className={f.mini}>
            <span>Carga</span>
            <input className={f.input} value={item.carga} onChange={set("carga")} placeholder="opcional" maxLength={40} />
          </label>
          <label className={f.obs}>
            <span>Observação</span>
            <input className={f.input} value={item.observacao} onChange={set("observacao")} placeholder="opcional" maxLength={200} />
          </label>
        </div>
      </div>
      <div className={f.itemAcoes}>
        <button type="button" aria-label="Subir" disabled={primeiro} onClick={() => onMover(-1)}>
          ↑
        </button>
        <button type="button" aria-label="Descer" disabled={ultimo} onClick={() => onMover(1)}>
          ↓
        </button>
        <button type="button" aria-label="Remover exercício" onClick={onRemover}>
          ✕
        </button>
      </div>
    </li>
  );
}

function BuscaExercicio({ onEscolher }: { onEscolher: (e: CatalogoExercicio) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<CatalogoExercicio[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [ativo, setAtivo] = useState(0);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRes(null);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => {
      buscarExercicios(q)
        .then((r) => {
          if (!vivo) return;
          setRes(r);
          setAtivo(0);
        })
        .catch(() => vivo && setRes([]))
        .finally(() => vivo && setBuscando(false));
    }, 220);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]);

  const escolher = (e: CatalogoExercicio) => {
    onEscolher(e);
    setQ("");
    setRes(null);
  };

  const rotuloTipo = useMemo(() => ({ forca: "", cardio: "cardio", isometria: "tempo" }) as Record<TipoExercicio, string>, []);

  return (
    <div className={f.busca}>
      <input
        className={f.input}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!res?.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setAtivo((a) => Math.min(a + 1, res.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setAtivo((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            escolher(res[ativo]);
          }
        }}
        placeholder="+ Adicionar exercício: digite como na ficha (ex.: pux front, agach hack, supino incli)"
        aria-label="Buscar exercício para adicionar"
        role="combobox"
        aria-expanded={Boolean(res?.length)}
        aria-controls="resultados-exercicio"
      />
      {buscando && <small className={f.muted}>Buscando…</small>}
      {res && (
        <ul id="resultados-exercicio" className={f.resultados} role="listbox">
          {res.length === 0 && <li className={f.nada}>Nada encontrado. Tente outra palavra (em português ou inglês).</li>}
          {res.map((e, n) => {
            const capa = e.imagens[0];
            return (
              <li key={e.id} role="option" aria-selected={n === ativo}>
                <button type="button" className={cx(f.resultado, n === ativo && f.resultadoOn)} onMouseEnter={() => setAtivo(n)} onClick={() => escolher(e)}>
                  <span className={f.itemFoto}>{capa ? <img src={capa} alt="" loading="lazy" /> : null}</span>
                  <span className={f.alunoTxt}>
                    <b>{e.nome}</b>
                    <small>
                      {[e.nome_en, e.equipamento, e.musculos.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  {rotuloTipo[e.tipo] && <span className={f.tag}>{rotuloTipo[e.tipo]}</span>}
                  {!e.principal && <span className={cx(f.tag, f.tagBib)}>biblioteca</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

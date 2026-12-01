"use client";

/* eslint-disable @next/next/no-img-element -- capas da biblioteca vêm de CDN */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  adicionarExercicioTreino,
  concluirExercicio,
  iniciarDescanso,
  registrarSerie,
  removerExercicio,
  type Anuncio,
  type Exercicio,
  type Treino,
} from "@/lib/api";
import { capaExercicio } from "@/lib/exercicioGuia";
import AjusteSheet from "./ajuste";
import BuscaExercicio from "./_components/BuscaExercicio";
import { ExercicioFigura, Visualizador } from "./_components/ExercicioFigura";
import { Resumo } from "./execucao";
import e from "./execucao.module.css";
import s from "./execucaoFicha.module.css";

type Modo = "series" | "tempo-series" | "tempo-unico" | "livre";
type Timer = { ate: number; total: number; pausadoEm: number | null };
type Descanso = Timer & { tipo: "serie" | "aparelho"; proximo: number };

const RAIO = 92;
const CIRC = 2 * Math.PI * RAIO;

function modoDe(ex: Exercicio): Modo {
  if (ex.tipo === "cardio" || (ex.duracao_s && !ex.series_total)) return "tempo-unico";
  if (ex.duracao_s && ex.series_total) return "tempo-series";
  if (ex.series_total) return "series";
  return "livre";
}

const kgDe = (carga: string | null) => {
  const m = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(carga ?? "");
  return m ? m[1].replace(",", ".") : "";
};

const mmss = (seg: number) => `${Math.floor(seg / 60)}:${String(Math.max(0, seg) % 60).padStart(2, "0")}`;

function prescricao(ex: Exercicio): string {
  const dur = ex.duracao_s ? (ex.duracao_s >= 60 && ex.duracao_s % 60 === 0 ? `${ex.duracao_s / 60} min` : `${ex.duracao_s}"`) : null;
  if (ex.series_total && dur) return `${ex.series_total} × ${dur}`;
  if (dur) return dur;
  if (ex.series_total && ex.repeticoes) return `${ex.series_total} × ${ex.repeticoes}`;
  if (ex.series_total) return `${ex.series_total} séries`;
  return ex.series;
}

function restante(t: Timer | null, agora: number): number {
  if (!t) return 0;
  const ref = t.pausadoEm ?? agora;
  return Math.max(0, Math.ceil((t.ate - ref) / 1000));
}

const criarTimer = (seg: number): Timer => ({ ate: Date.now() + seg * 1000, total: seg, pausadoEm: null });

function pausarOuRetomar<T extends Timer>(t: T): T {
  if (t.pausadoEm === null) return { ...t, pausadoEm: Date.now() };
  return { ...t, ate: t.ate + (Date.now() - t.pausadoEm), pausadoEm: null };
}

function vibrar() {
  try {
    navigator.vibrate?.([200, 80, 200]);
  } catch {
    /* sem vibração no aparelho */
  }
}

export default function ExecucaoFicha({ treino: inicial, onSair }: { treino: Treino; onSair: () => void }) {
  const [treino, setTreino] = useState(inicial);
  const [idx, setIdx] = useState(() => Math.max(0, inicial.exercicios.findIndex((x) => !x.concluido)));
  const [descanso, setDescanso] = useState<Descanso | null>(null);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [carga, setCarga] = useState("");
  const [reps, setReps] = useState("");
  const [anuncio, setAnuncio] = useState<Anuncio | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [final, setFinal] = useState(false);
  const [vendoGuia, setVendoGuia] = useState(false);
  const [vendoLista, setVendoLista] = useState(false);
  const [ajustando, setAjustando] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());

  const ex = treino.exercicios[idx];
  const modo = modoDe(ex);
  const feitas = ex.series_feitas ?? 0;
  const total = ex.series_total ?? (modo === "tempo-unico" ? 1 : 0);
  const concluidos = treino.exercicios.filter((x) => x.concluido).length;
  const descansoAparelhos = treino.descanso_aparelhos_s ?? 90;

  // relógio: só tica enquanto há descanso ou cronômetro rodando
  const rodando = Boolean((descanso && descanso.pausadoEm === null) || (timer && timer.pausadoEm === null));
  useEffect(() => {
    if (!rodando) return;
    const id = setInterval(() => setAgora(Date.now()), 250);
    return () => clearInterval(id);
  }, [rodando]);

  // ao entrar num aparelho: carga e repetições sugeridas, e o anúncio da TV
  const exRef = useRef(ex);
  exRef.current = ex;
  useEffect(() => {
    const atual = exRef.current;
    setCarga(kgDe(atual.carga).replace(".", ","));
    setReps(atual.repeticoes && /^\d+$/.test(atual.repeticoes.trim()) ? atual.repeticoes.trim() : "");
    setTimer(null);
    let vivo = true;
    iniciarDescanso(treino.treino_id, atual.ordem)
      .then((d) => vivo && setAnuncio(d.campanha))
      .catch(() => vivo && setAnuncio(null));
    return () => {
      vivo = false;
    };
  }, [treino.treino_id, ex.ordem]);

  const proximoPendente = useCallback(
    (lista: Exercicio[], depoisDe: number) => {
      const pend = lista.map((x, n) => ({ x, n })).filter(({ x, n }) => !x.concluido && n !== depoisDe);
      return (pend.find(({ n }) => n > depoisDe) ?? pend[0])?.n ?? null;
    },
    [],
  );

  const terminarAparelho = useCallback(
    async (lista: Exercicio[]) => {
      const atual = lista[idx];
      const r = await concluirExercicio(treino.treino_id, atual.ordem);
      const atualizada = lista.map((x, n) => (n === idx ? { ...x, concluido: true } : x));
      setTreino((t) => ({ ...t, exercicios: atualizada }));
      if (r.treino_concluido) {
        setFinal(true);
        return;
      }
      const prox = proximoPendente(atualizada, idx);
      if (prox === null) {
        setFinal(true);
        return;
      }
      if (descansoAparelhos > 0) setDescanso({ ...criarTimer(descansoAparelhos), tipo: "aparelho", proximo: prox });
      else setIdx(prox);
    },
    [descansoAparelhos, idx, proximoPendente, treino.treino_id],
  );

  const concluirSerie = useCallback(
    async (cargaKg: number | null, repeticoes: number | null) => {
      setErro(null);
      setOcupado(true);
      try {
        const r = await registrarSerie(treino.treino_id, ex.ordem, cargaKg, repeticoes);
        setTreino(r);
        const novo = r.exercicios[idx];
        const fim = !novo.series_total || (novo.series_feitas ?? 0) >= novo.series_total;
        setTimer(null);
        if (fim) await terminarAparelho(r.exercicios);
        else if (novo.descanso_segundos > 0) setDescanso({ ...criarTimer(novo.descanso_segundos), tipo: "serie", proximo: idx });
      } catch (err) {
        setErro(err instanceof Error ? err.message : "Falha ao salvar a série");
      } finally {
        setOcupado(false);
      }
    },
    [ex.ordem, idx, terminarAparelho, treino.treino_id],
  );

  const sairDoDescanso = useCallback(() => {
    if (!descanso) return;
    if (descanso.tipo === "aparelho") setIdx(descanso.proximo);
    setDescanso(null);
  }, [descanso]);

  // fim do descanso ou do cronômetro do exercício
  const restoDescanso = restante(descanso, agora);
  const restoTimer = restante(timer, agora);
  useEffect(() => {
    if (descanso && descanso.pausadoEm === null && restoDescanso === 0) {
      vibrar();
      sairDoDescanso();
    }
  }, [descanso, restoDescanso, sairDoDescanso]);
  const timerAcabou = Boolean(timer && timer.pausadoEm === null && restoTimer === 0);
  useEffect(() => {
    if (!timerAcabou || ocupado) return;
    vibrar();
    void concluirSerie(null, null);
  }, [timerAcabou, ocupado, concluirSerie]);

  const kgNum = carga.trim() ? Number(carga.replace(",", ".")) : null;
  const repsNum = reps.trim() ? Number(reps) : null;
  const mudarCarga = (delta: number) => {
    const novo = Math.max(0, Math.round(((kgNum ?? 0) + delta) * 10) / 10);
    setCarga(String(novo).replace(".", ","));
  };

  // Depois de editar (ajustar, trocar, tirar ou pôr exercício), continua no
  // mesmo exercício; se ele saiu do treino, vai para o primeiro pendente.
  function aplicarEdicao(novo: Treino) {
    const atualId = ex.exercicio_id;
    setTreino(novo);
    const mesmo = novo.exercicios.findIndex((x) => x.exercicio_id === atualId && !x.concluido);
    const pendente = novo.exercicios.findIndex((x) => !x.concluido);
    if (mesmo >= 0) setIdx(mesmo);
    else if (pendente >= 0) setIdx(pendente);
    else setFinal(true);
  }

  if (final) return <Resumo treino={treino} onSair={onSair} />;

  const proximo = descanso?.tipo === "aparelho" ? treino.exercicios[descanso.proximo] : null;

  return (
    <main className={e.page}>
      <div className={e.wrap}>
        <header className={e.head}>
          <button className={e.back} onClick={onSair} aria-label="Sair do treino">
            ←
          </button>
          <div className={e.headTxt}>
            <div className={e.title}>{treino.ficha_letra ? `Treino ${treino.ficha_letra}` : "Meu treino"}</div>
            <div className={e.sub}>
              {concluidos} de {treino.exercicios.length} aparelhos
            </div>
          </div>
          <button className={s.verFicha} onClick={() => setVendoLista(true)}>
            {treino.ficha_letra ? "Ver ficha" : "Exercícios"}
          </button>
        </header>

        <div className={e.bars} aria-hidden>
          {treino.exercicios.map((x, n) => (
            <span key={x.ordem} className={x.concluido ? e.done : n === idx ? e.cur : e.todo} />
          ))}
        </div>

        {descanso ? (
          <section className={s.descanso} aria-live="polite">
            <div className={s.descansoRotulo}>{descanso.tipo === "serie" ? "DESCANSO ENTRE SÉRIES" : "TROCA DE APARELHO"}</div>
            <Anel resto={restoDescanso} total={descanso.total} texto={mmss(restoDescanso)} />
            {descanso.tipo === "serie" ? (
              <p className={s.depois}>
                Próxima: <b>série {feitas + 1} de {total}</b> · {ex.nome}
              </p>
            ) : (
              proximo && (
                <div className={s.proximo}>
                  <span className={s.proximoFoto}>
                    {capaExercicio(proximo.imagem_url, proximo.imagens) && (
                      <img src={capaExercicio(proximo.imagem_url, proximo.imagens)!} alt="" />
                    )}
                  </span>
                  <span>
                    <small>A SEGUIR</small>
                    <b>{proximo.nome}</b>
                    <span>
                      {proximo.aparelho ? `Aparelho ${proximo.aparelho} · ` : ""}
                      {prescricao(proximo)}
                    </span>
                  </span>
                </div>
              )
            )}
            <div className={s.descansoBotoes}>
              <button className={e.ghost} onClick={() => setDescanso((d) => (d ? { ...d, ate: d.ate + 15000, total: d.total + 15 } : d))}>
                +15s
              </button>
              <button className={e.ghost} onClick={() => setDescanso((d) => (d ? pausarOuRetomar(d) : d))}>
                {descanso.pausadoEm ? "Retomar" : "Pausar"}
              </button>
              <button className={e.cta} onClick={sairDoDescanso}>
                {descanso.tipo === "serie" ? "Já estou pronto" : "Ir agora"}
              </button>
            </div>
            {anuncio && descanso.tipo === "aparelho" && <Oferta anuncio={anuncio} />}
          </section>
        ) : (
          <>
            <section className={s.card}>
              <ExercicioFigura exercicio={ex} onAbrir={() => setVendoGuia(true)} />
              <div className={s.info}>
                {ex.aparelho && (
                  <div className={s.aparelho} aria-label={`Aparelho número ${ex.aparelho}`}>
                    <small>APARELHO</small>
                    <b>{ex.aparelho}</b>
                  </div>
                )}
                <div className={s.nomeBloco}>
                  <h2 className={s.nome}>{ex.nome}</h2>
                  <div className={s.prescricao}>
                    <span>{prescricao(ex)}</span>
                    {ex.musculos?.[0] && <small>{ex.musculos.slice(0, 2).join(" · ")}</small>}
                  </div>
                </div>
                <div className={s.acoesCard}>
                  <button className={s.comoFazer} onClick={() => setVendoGuia(true)} aria-haspopup="dialog">
                    Como fazer
                  </button>
                  <button className={s.comoFazer} onClick={() => setAjustando(true)} aria-haspopup="dialog">
                    ⚙ Ajustar
                  </button>
                </div>
              </div>

              {total > 1 && (
                <div className={s.series} aria-label={`${feitas} de ${total} séries feitas`}>
                  {Array.from({ length: total }, (_, n) => (
                    <span key={n} className={n < feitas ? s.serieFeita : n === feitas ? s.serieAtual : s.serieFalta}>
                      {n < feitas ? "✓" : n + 1}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {modo === "series" && (
              <section className={s.controle}>
                <div className={s.campos}>
                  <Passo
                    rotulo="Carga (kg)"
                    valor={carga}
                    onChange={setCarga}
                    onMenos={() => mudarCarga(-2.5)}
                    onMais={() => mudarCarga(2.5)}
                    decimal
                  />
                  <Passo
                    rotulo="Repetições"
                    valor={reps}
                    onChange={setReps}
                    onMenos={() => setReps(String(Math.max(0, (repsNum ?? 0) - 1)))}
                    onMais={() => setReps(String((repsNum ?? 0) + 1))}
                  />
                </div>
                <button className={e.cta} disabled={ocupado} onClick={() => concluirSerie(kgNum, repsNum)}>
                  {ocupado ? "Salvando…" : `✓ Concluir série ${feitas + 1} de ${total}`}
                </button>
              </section>
            )}

            {(modo === "tempo-series" || modo === "tempo-unico") && (
              <section className={s.controle}>
                {timer ? (
                  <>
                    <Anel resto={restoTimer} total={timer.total} texto={mmss(restoTimer)} />
                    <div className={s.descansoBotoes}>
                      <button className={e.ghost} onClick={() => setTimer((t) => (t ? pausarOuRetomar(t) : t))}>
                        {timer.pausadoEm ? "Retomar" : "Pausar"}
                      </button>
                      <button className={e.cta} disabled={ocupado} onClick={() => concluirSerie(null, null)}>
                        Concluir agora
                      </button>
                    </div>
                  </>
                ) : (
                  <button className={e.cta} disabled={ocupado} onClick={() => setTimer(criarTimer(ex.duracao_s ?? 60))}>
                    ▶ {modo === "tempo-unico" ? `Iniciar ${prescricao(ex)}` : `Iniciar série ${feitas + 1} de ${total} (${ex.duracao_s}")`}
                  </button>
                )}
              </section>
            )}

            {modo === "livre" && (
              <section className={s.controle}>
                <p className={s.depois}>A ficha não define séries para este exercício. Faça como o professor orientou.</p>
                <button className={e.cta} disabled={ocupado} onClick={() => concluirSerie(kgNum, null)}>
                  ✓ Concluir exercício
                </button>
              </section>
            )}

            {erro && <p className={e.erro}>{erro}</p>}

            <button
              className={s.pular}
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                try {
                  await terminarAparelho(treino.exercicios);
                } catch (err) {
                  setErro(err instanceof Error ? err.message : "Falha ao pular");
                } finally {
                  setOcupado(false);
                }
              }}
            >
              Pular este aparelho
            </button>
          </>
        )}
      </div>

      {vendoGuia && <Visualizador exercicios={treino.exercicios} atual={idx} onFechar={() => setVendoGuia(false)} />}
      {vendoLista && (
        <ListaFicha
          treino={treino}
          atual={idx}
          onEscolher={(n) => {
            setDescanso(null);
            setIdx(n);
            setVendoLista(false);
          }}
          onEditar={aplicarEdicao}
          onFechar={() => setVendoLista(false)}
        />
      )}
      {ajustando && (
        <AjusteSheet
          treinoId={treino.treino_id}
          ex={ex}
          podeRemover={treino.exercicios.length > 1}
          onTreino={(t) => aplicarEdicao(t)}
          onFechar={() => setAjustando(false)}
        />
      )}
    </main>
  );
}

function Anel({ resto, total, texto }: { resto: number; total: number; texto: string }) {
  const offset = CIRC * (1 - resto / Math.max(total, 1));
  return (
    <div className={s.anel}>
      <svg viewBox="0 0 208 208" width="208" height="208" aria-hidden>
        <circle cx="104" cy="104" r={RAIO} fill="none" stroke="#1e2126" strokeWidth="14" />
        <circle
          cx="104"
          cy="104"
          r={RAIO}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={CIRC}
          strokeDashoffset={offset}
          transform="rotate(-90 104 104)"
          style={{ transition: "stroke-dashoffset 0.25s linear" }}
        />
      </svg>
      <span className={s.anelTexto}>{texto}</span>
    </div>
  );
}

function Passo({
  rotulo,
  valor,
  onChange,
  onMenos,
  onMais,
  decimal,
}: {
  rotulo: string;
  valor: string;
  onChange: (v: string) => void;
  onMenos: () => void;
  onMais: () => void;
  decimal?: boolean;
}) {
  return (
    <label className={s.passo}>
      <span>{rotulo}</span>
      <div>
        <button type="button" onClick={onMenos} aria-label={`Diminuir ${rotulo}`}>
          −
        </button>
        <input
          inputMode={decimal ? "decimal" : "numeric"}
          value={valor}
          placeholder="–"
          onChange={(ev) => onChange(ev.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ""))}
        />
        <button type="button" onClick={onMais} aria-label={`Aumentar ${rotulo}`}>
          +
        </button>
      </div>
    </label>
  );
}

function Oferta({ anuncio }: { anuncio: Anuncio }) {
  return (
    <div className={s.oferta}>
      <span className={s.ofertaDesconto}>
        <b>{anuncio.desconto}</b>
        <small>OFF</small>
      </span>
      <p>
        <strong>{anuncio.marca}</strong> · {anuncio.corpo}
        <small>Olhe para a TV da academia para escanear o QR Code.</small>
      </p>
    </div>
  );
}

function ListaFicha({
  treino,
  atual,
  onEscolher,
  onEditar,
  onFechar,
}: {
  treino: Treino;
  atual: number;
  onEscolher: (n: number) => void;
  onEditar: (t: Treino) => void;
  onFechar: () => void;
}) {
  const [adicionando, setAdicionando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function editar(acao: () => Promise<Treino>) {
    setOcupado(true);
    setErro(null);
    try {
      onEditar(await acao());
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível alterar o treino");
    } finally {
      setOcupado(false);
    }
  }

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onFechar();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onFechar]);
  return (
    <div className={s.fundo} onClick={onFechar}>
      <div
        className={s.lista}
        role="dialog"
        aria-modal="true"
        aria-label={treino.ficha_letra ? `Treino ${treino.ficha_letra}` : "Meu treino"}
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className={s.listaTopo}>
          <b>{treino.ficha_letra ? `Treino ${treino.ficha_letra}` : "Meu treino"}</b>
          <button onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </div>
        <p className={s.depois}>Aparelho ocupado? Escolha outro e volte depois. Você também pode tirar ou pôr exercícios.</p>
        <ol>
          {treino.exercicios.map((x, n) => {
            const capa = capaExercicio(x.imagem_url, x.imagens);
            return (
              <li key={x.ordem}>
                <button className={`${s.linha} ${n === atual ? s.linhaAtual : ""}`} disabled={x.concluido} onClick={() => onEscolher(n)}>
                  <span className={s.linhaAparelho}>{x.aparelho ?? "–"}</span>
                  <span className={s.proximoFoto}>{capa && <img src={capa} alt="" />}</span>
                  <span className={s.linhaTxt}>
                    <b>{x.nome}</b>
                    <small>
                      {prescricao(x)}
                      {x.series_total ? ` · ${x.series_feitas ?? 0}/${x.series_total} séries` : ""}
                    </small>
                  </span>
                  <span className={s.linhaStatus}>{x.concluido ? "✓" : n === atual ? "agora" : ""}</span>
                </button>
                {!x.concluido && treino.exercicios.length > 1 && (
                  <button
                    type="button"
                    className={s.tirar}
                    disabled={ocupado}
                    aria-label={`Tirar ${x.nome} do treino`}
                    onClick={() => editar(() => removerExercicio(treino.treino_id, x.ordem))}
                  >
                    ✕
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        {erro && <p className={s.erroLista}>{erro}</p>}
        {adicionando ? (
          <div className={s.adicionar}>
            <BuscaExercicio
              autoFocus
              jaEscolhidos={treino.exercicios.map((x) => x.exercicio_id ?? "")}
              onEscolher={(novo) => {
                setAdicionando(false);
                void editar(() => adicionarExercicioTreino(treino.treino_id, novo.id));
              }}
            />
          </div>
        ) : (
          <button type="button" className={s.adicionarBtn} disabled={ocupado} onClick={() => setAdicionando(true)}>
            + Adicionar exercício
          </button>
        )}
      </div>
    </div>
  );
}

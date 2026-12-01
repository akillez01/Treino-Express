"use client";

/* eslint-disable @next/next/no-img-element -- capas vêm da biblioteca (CDN) */
import { useEffect, useState } from "react";
import { DIAS_SEMANA, iniciarDivisao, minhaFicha, type Ficha, type FichaDivisao, type Treino } from "@/lib/api";
import { capaExercicio } from "@/lib/exercicioGuia";
import s from "./minhaFicha.module.css";

function minutosEstimados(d: FichaDivisao, descansoSeries: number): number {
  let total = 0;
  for (const i of d.itens) {
    if (i.tipo === "cardio" || (i.duracao_s && !i.series)) total += i.duracao_s ?? 600;
    else total += (i.series ?? 3) * ((i.duracao_s ?? 40) + descansoSeries);
  }
  return Math.max(5, Math.round(total / 60 / 5) * 5);
}

const dataCurta = (iso: string) =>
  new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "");

export default function MinhaFicha({ onIniciar }: { onIniciar: (t: Treino) => void }) {
  const [ficha, setFicha] = useState<Ficha | null | undefined>(undefined);
  const [iniciando, setIniciando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    minhaFicha()
      .then(setFicha)
      .catch(() => setFicha(null));
  }, []);

  if (ficha === undefined) return <div className={s.esqueleto} aria-busy="true" />;
  if (ficha === null) return null;

  const hojeDia = new Date().getDay();
  const principal = ficha.divisoes.find((d) => d.id === ficha.proxima_divisao_id) ?? ficha.divisoes[0];
  const ehHoje = principal.id === ficha.hoje_divisao_id;
  const outras = ficha.divisoes.filter((d) => d.id !== principal.id);
  const letraDoDia = new Map<number, string>();
  ficha.divisoes.forEach((d) => d.dias.forEach((dia) => letraDoDia.set(dia, d.letra)));
  const temSemana = letraDoDia.size > 0;

  async function iniciar(d: FichaDivisao) {
    setErro(null);
    setIniciando(d.id);
    try {
      onIniciar(await iniciarDivisao(d.id));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível iniciar o treino");
      setIniciando(null);
    }
  }

  return (
    <section className={s.ficha} aria-labelledby="minha-ficha-titulo">
      <div className={s.topo}>
        <h2 id="minha-ficha-titulo" className={s.titulo}>
          Minha ficha
        </h2>
        <span className={s.meta}>
          {ficha.professor ? `Prof. ${ficha.professor}` : "Ficha da academia"}
          {ficha.valida_ate && ` · até ${dataCurta(ficha.valida_ate + "T12:00:00")}`}
        </span>
      </div>

      {ficha.vencida && (
        <p className={s.aviso}>Sua ficha venceu. Peça ao professor para renovar o treino.</p>
      )}

      {temSemana && (
        <div className={s.semana} aria-label="Sua semana de treinos">
          {DIAS_SEMANA.map((nome, dia) => (
            <div key={nome} className={`${s.dia} ${dia === hojeDia ? s.diaHoje : ""} ${letraDoDia.has(dia) ? s.diaTreino : ""}`}>
              <small>{nome}</small>
              <b>{letraDoDia.get(dia) ?? "·"}</b>
            </div>
          ))}
        </div>
      )}

      <button className={s.hoje} onClick={() => iniciar(principal)} disabled={iniciando !== null}>
        <span className={s.letra}>{principal.letra}</span>
        <span className={s.hojeTxt}>
          <small>{ehHoje ? "TREINO DE HOJE" : temSemana ? "HOJE É DESCANSO · SE QUISER" : "PRÓXIMO TREINO"}</small>
          <b>Treino {principal.letra}</b>
          <span>
            {principal.itens.length} aparelhos · ~{minutosEstimados(principal, ficha.descanso_series_s)} min
            {principal.ultimo_treino_em && ` · último em ${dataCurta(principal.ultimo_treino_em)}`}
          </span>
        </span>
        <span className={s.capas} aria-hidden>
          {principal.itens.slice(0, 3).map((i) => {
            const capa = capaExercicio(i.imagem_url, i.imagens);
            return capa ? <img key={i.id} src={capa} alt="" /> : null;
          })}
        </span>
        <span className={s.ir}>{iniciando === principal.id ? "…" : "Começar →"}</span>
      </button>

      {outras.length > 0 && (
        <div className={s.outras}>
          {outras.map((d) => (
            <button key={d.id} className={s.outra} onClick={() => iniciar(d)} disabled={iniciando !== null}>
              <span className={s.letraPequena}>{d.letra}</span>
              <span>
                <b>Treino {d.letra}</b>
                <small>
                  {d.itens.length} aparelhos
                  {d.dias.length > 0 && ` · ${d.dias.map((x) => DIAS_SEMANA[x]).join(", ")}`}
                </small>
              </span>
              <i aria-hidden>{iniciando === d.id ? "…" : "›"}</i>
            </button>
          ))}
        </div>
      )}
      {erro && <p className={s.aviso}>{erro}</p>}
    </section>
  );
}

"use client";

/* eslint-disable @next/next/no-img-element -- quadros WebP já otimizados, servidos estáticos */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Exercicio } from "@/lib/api";
import { midiaExercicio } from "@/lib/exercicioGuia";
import s from "./exercicioFigura.module.css";

export type Modo = "animar" | "inicio" | "fim";

/** Demonstração animada: alterna posição inicial e final em ciclo suave. */
export function DemoExercicio({
  imagemUrl,
  imagens,
  nome,
  modo = "animar",
  ajuste = "cover",
  className,
}: {
  imagemUrl: string | null;
  imagens?: string[] | null;
  nome: string;
  modo?: Modo;
  ajuste?: "cover" | "contain";
  className?: string;
}) {
  const { quadros, fallback } = midiaExercicio(imagemUrl, imagens);
  const refA = useRef<HTMLImageElement>(null);
  const refB = useRef<HTMLImageElement>(null);
  const primeiro = quadros?.[0];
  const [prontos, setProntos] = useState<[boolean, boolean]>([false, false]);
  const marcar = (n: 0 | 1) => setProntos((p) => (p[n] ? p : n === 0 ? [true, p[1]] : [p[0], true]));

  // Imagem vinda do cache pode terminar antes do React ligar o onLoad.
  useEffect(() => {
    setProntos([Boolean(refA.current?.complete), Boolean(refB.current?.complete)]);
  }, [primeiro]);

  if (!quadros) {
    return (
      <div className={`${s.demo} ${s.semFoto} ${className ?? ""}`}>
        {fallback ? <img src={fallback} alt={nome} /> : <span aria-hidden>🏋</span>}
      </div>
    );
  }

  const pronto = prontos[0] && prontos[1];
  return (
    <div
      className={`${s.demo} ${ajuste === "contain" ? s.contain : ""} ${pronto ? "" : s.carregando} ${className ?? ""}`}
      data-modo={modo}
      role="img"
      aria-label={`Demonstração de ${nome}: posição inicial e final`}
    >
      <img ref={refA} src={quadros[0]} alt="" className={s.quadroA} onLoad={() => marcar(0)} onError={() => marcar(0)} draggable={false} />
      <img ref={refB} src={quadros[1]} alt="" className={s.quadroB} onLoad={() => marcar(1)} onError={() => marcar(1)} draggable={false} />
      <span className={s.fase} aria-hidden>
        <b className={s.faseA}>Início</b>
        <b className={s.faseB}>Fim</b>
      </span>
    </div>
  );
}

/** Demonstração no card do treino: ocupa a largura e abre o guia ao tocar. */
export function ExercicioFigura({ exercicio, onAbrir }: { exercicio: Exercicio; onAbrir: () => void }) {
  return (
    <button
      type="button"
      className={s.figura}
      onClick={onAbrir}
      aria-haspopup="dialog"
      aria-label={`Ver como fazer ${exercicio.nome}`}
    >
      <DemoExercicio
        key={exercicio.ordem}
        imagemUrl={exercicio.imagem_url}
        imagens={exercicio.imagens}
        nome={exercicio.nome}
      />
    </button>
  );
}

export function Visualizador({
  exercicios,
  atual,
  onFechar,
}: {
  exercicios: Exercicio[];
  atual: number;
  onFechar: () => void;
}) {
  const [i, setI] = useState(atual);
  const [modo, setModo] = useState<Modo>("animar");
  const [direcao, setDirecao] = useState<"esq" | "dir" | null>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const toque = useRef<{ x: number; y: number } | null>(null);
  const ex = exercicios[i];
  const { guia } = midiaExercicio(ex.imagem_url, ex.imagens);
  const musculos = guia?.musculos ?? ex.musculos ?? [];

  const irPara = useCallback(
    (alvo: number) => {
      const n = Math.min(exercicios.length - 1, Math.max(0, alvo));
      setI((v) => {
        if (n !== v) setDirecao(n > v ? "dir" : "esq");
        return n;
      });
    },
    [exercicios.length],
  );

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    fecharRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFechar();
      if (e.key === "ArrowRight") setI((v) => Math.min(exercicios.length - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      anterior?.focus();
    };
  }, [exercicios.length, onFechar]);

  function pointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    toque.current = { x: e.clientX, y: e.clientY };
  }

  function pointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const ini = toque.current;
    toque.current = null;
    if (!ini) return;
    const dx = e.clientX - ini.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - ini.y)) irPara(i + (dx < 0 ? 1 : -1));
  }

  return (
    <div className={s.fundo} onClick={onFechar}>
      <div
        className={s.painel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="visualizador-titulo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={s.topo}>
          <span className={s.posicao}>
            {i + 1} de {exercicios.length}
            {i === atual && <b> · agora</b>}
          </span>
          <button ref={fecharRef} type="button" className={s.fechar} onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className={s.palco} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={() => (toque.current = null)}>
          <button type="button" className={`${s.seta} ${s.setaEsq}`} onClick={() => irPara(i - 1)} disabled={i === 0} aria-label="Ver exercício anterior">
            ‹
          </button>
          <div key={ex.ordem} className={direcao === "dir" ? s.entraDir : direcao === "esq" ? s.entraEsq : s.entra}>
            <DemoExercicio
              imagemUrl={ex.imagem_url}
              imagens={ex.imagens}
              nome={ex.nome}
              modo={modo}
              ajuste="contain"
              className={s.demoGrande}
            />
          </div>
          <button
            type="button"
            className={`${s.seta} ${s.setaDir}`}
            onClick={() => irPara(i + 1)}
            disabled={i === exercicios.length - 1}
            aria-label="Ver exercício seguinte"
          >
            ›
          </button>
        </div>

        <div className={s.modos} role="radiogroup" aria-label="Como mostrar o exercício">
          {(
            [
              ["animar", "▶ Movimento"],
              ["inicio", "Início"],
              ["fim", "Fim"],
            ] as const
          ).map(([valor, rotulo]) => (
            <button key={valor} type="button" role="radio" aria-checked={modo === valor} className={modo === valor ? s.modoOn : ""} onClick={() => setModo(valor)}>
              {rotulo}
            </button>
          ))}
        </div>

        <h2 id="visualizador-titulo" className={s.nome}>
          {ex.nome}
        </h2>
        <div className={s.badges}>
          <span>{ex.series}</span>
          {ex.carga && <span>{ex.carga}</span>}
          <span>{ex.descanso_segundos}s descanso</span>
        </div>

        {musculos.length > 0 && (
          <div className={s.musculos}>
            {musculos.map((m, n) => (
              <span key={m} className={n === 0 ? s.musculoPrincipal : ""}>
                {m}
              </span>
            ))}
          </div>
        )}
        {guia ? (
          <>
            <h3 className={s.secao}>Como fazer</h3>
            <ol className={s.passos}>
              {guia.passos.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
            <p className={s.cuidado}>
              <b>Atenção</b>
              {guia.cuidado}
            </p>
          </>
        ) : (
          (ex.instrucoes_en?.length ?? 0) > 0 && (
            <details className={s.original}>
              <summary>Instruções originais (inglês)</summary>
              <ol className={s.passos}>
                {ex.instrucoes_en!.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
            </details>
          )
        )}

        <div className={s.trilha} role="tablist" aria-label="Exercícios do treino">
          {exercicios.map((e, n) => {
            const capa = midiaExercicio(e.imagem_url, e.imagens).quadros?.[0] ?? e.imagem_url;
            return (
              <button
                key={e.ordem}
                type="button"
                role="tab"
                aria-selected={n === i}
                aria-label={`${e.nome}${n < atual ? " (feito)" : n === atual ? " (atual)" : ""}`}
                className={`${s.mini} ${n === i ? s.miniSel : ""} ${n < atual ? s.miniFeito : ""}`}
                onClick={() => irPara(n)}
              >
                {capa ? <img src={capa} alt="" draggable={false} /> : <span aria-hidden>🏋</span>}
                {n < atual && <i aria-hidden>✓</i>}
                {n === atual && <em aria-hidden />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

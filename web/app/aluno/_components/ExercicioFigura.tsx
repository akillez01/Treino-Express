"use client";

/* eslint-disable @next/next/no-img-element -- ilustrações locais de 143px, sem ganho com next/image */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Exercicio } from "@/lib/api";
import s from "./exercicioFigura.module.css";

/** Miniatura do exercício: inclina com o dedo/mouse e abre o visualizador. */
export function ExercicioFigura({
  exercicios,
  indice,
  descansando = false,
}: {
  exercicios: Exercicio[];
  indice: number;
  descansando?: boolean;
}) {
  const ex = exercicios[indice];
  const ref = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);

  function inclinar(e: ReactPointerEvent<HTMLButtonElement>) {
    const el = ref.current;
    if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 14).toFixed(1)}deg`);
    el.style.setProperty("--ry", `${(x * 14).toFixed(1)}deg`);
    el.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(0)}%`);
    el.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(0)}%`);
  }

  function soltar() {
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`${s.figura} ${descansando ? s.respira : ""}`}
        onPointerMove={inclinar}
        onPointerLeave={soltar}
        onClick={() => setAberto(true)}
        aria-label={`Ver ${ex.nome} em tamanho grande`}
        aria-haspopup="dialog"
      >
        {ex.imagem_url ? <img key={ex.ordem} src={ex.imagem_url} alt="" draggable={false} /> : <span aria-hidden>🏋</span>}
        <span className={s.brilho} aria-hidden />
        <span className={s.expandir} aria-hidden>
          ⤢
        </span>
      </button>
      {aberto && <Visualizador exercicios={exercicios} atual={indice} onFechar={() => setAberto(false)} />}
    </>
  );
}

function Visualizador({
  exercicios,
  atual,
  onFechar,
}: {
  exercicios: Exercicio[];
  atual: number;
  onFechar: () => void;
}) {
  const [i, setI] = useState(atual);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [direcao, setDirecao] = useState<"esq" | "dir" | null>(null);
  const fecharRef = useRef<HTMLButtonElement>(null);
  const toque = useRef<{ x: number; y: number; t: number } | null>(null);
  const ultimoTap = useRef(0);
  const ex = exercicios[i];

  const ir = useCallback(
    (delta: number) => {
      setZoom(null);
      setDirecao(delta > 0 ? "dir" : "esq");
      setI((v) => Math.min(exercicios.length - 1, Math.max(0, v + delta)));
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
      if (e.key === "ArrowRight") ir(1);
      if (e.key === "ArrowLeft") ir(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      anterior?.focus();
    };
  }, [ir, onFechar]);

  function pointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    toque.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  }

  function pointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const ini = toque.current;
    toque.current = null;
    if (!ini) return;
    const dx = e.clientX - ini.x;
    const dy = e.clientY - ini.y;
    if (!zoom && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      ir(dx < 0 ? 1 : -1);
      return;
    }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const agora = Date.now();
      if (agora - ultimoTap.current < 300) {
        const r = e.currentTarget.getBoundingClientRect();
        setZoom((z) =>
          z ? null : { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 },
        );
        ultimoTap.current = 0;
      } else {
        ultimoTap.current = agora;
      }
    }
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

        <div
          className={s.palco}
          onPointerDown={pointerDown}
          onPointerUp={pointerUp}
          onPointerCancel={() => (toque.current = null)}
        >
          <button type="button" className={`${s.seta} ${s.setaEsq}`} onClick={() => ir(-1)} disabled={i === 0} aria-label="Ver exercício anterior">
            ‹
          </button>
          <div
            key={ex.ordem}
            className={`${s.imagem} ${direcao === "dir" ? s.entraDir : direcao === "esq" ? s.entraEsq : s.entra}`}
          >
            {ex.imagem_url ? (
              <img
                src={ex.imagem_url}
                alt={ex.nome}
                draggable={false}
                style={zoom ? { transform: "scale(1.8)", transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
              />
            ) : (
              <span aria-hidden>🏋</span>
            )}
          </div>
          <button
            type="button"
            className={`${s.seta} ${s.setaDir}`}
            onClick={() => ir(1)}
            disabled={i === exercicios.length - 1}
            aria-label="Ver exercício seguinte"
          >
            ›
          </button>
        </div>
        <p className={s.dica}>{zoom ? "Toque duas vezes para afastar" : "Toque duas vezes para aproximar · deslize para ver outros"}</p>

        <h2 id="visualizador-titulo" className={s.nome}>
          {ex.nome}
        </h2>
        <div className={s.badges}>
          <span>{ex.series}</span>
          {ex.carga && <span>{ex.carga}</span>}
          <span>{ex.descanso_segundos}s descanso</span>
        </div>

        <div className={s.trilha} role="tablist" aria-label="Exercícios do treino">
          {exercicios.map((e, n) => (
            <button
              key={e.ordem}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={`${e.nome}${n < atual ? " (feito)" : n === atual ? " (atual)" : ""}`}
              className={`${s.mini} ${n === i ? s.miniSel : ""} ${n < atual ? s.miniFeito : ""}`}
              onClick={() => {
                setZoom(null);
                setDirecao(n > i ? "dir" : "esq");
                setI(n);
              }}
            >
              {e.imagem_url ? <img src={e.imagem_url} alt="" draggable={false} /> : <span aria-hidden>🏋</span>}
              {n < atual && <i aria-hidden>✓</i>}
              {n === atual && <em aria-hidden />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

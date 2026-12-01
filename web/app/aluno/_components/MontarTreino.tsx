"use client";

/* eslint-disable @next/next/no-img-element -- fotos estáticas da biblioteca */
import { useEffect, useState } from "react";
import { montarTreino, type CatalogoExercicio, type Treino } from "@/lib/api";
import BuscaExercicio from "./BuscaExercicio";
import s from "./montarTreino.module.css";

export default function MontarTreino({ onIniciar, onFechar }: { onIniciar: (t: Treino) => void; onFechar: () => void }) {
  const [escolhidos, setEscolhidos] = useState<CatalogoExercicio[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onFechar]);

  function mover(n: number, delta: number) {
    setEscolhidos((lista) => {
      const nova = [...lista];
      const [x] = nova.splice(n, 1);
      nova.splice(n + delta, 0, x);
      return nova;
    });
  }

  async function comecar() {
    setEnviando(true);
    setErro(null);
    try {
      onIniciar(await montarTreino(escolhidos.map((e) => e.id)));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível montar o treino");
      setEnviando(false);
    }
  }

  return (
    <div className={s.fundo} onClick={onFechar}>
      <div className={s.painel} role="dialog" aria-modal="true" aria-labelledby="montar-titulo" onClick={(e) => e.stopPropagation()}>
        <div className={s.topo}>
          <h2 id="montar-titulo">Montar meu treino</h2>
          <button type="button" className={s.fechar} onClick={onFechar} aria-label="Fechar">
            ✕
          </button>
        </div>

        {escolhidos.length > 0 && (
          <ol className={s.escolhidos}>
            {escolhidos.map((e, n) => (
              <li key={e.id}>
                <span className={s.num}>{n + 1}</span>
                <span className={s.foto}>{e.imagens[0] ? <img src={e.imagens[0]} alt="" /> : null}</span>
                <span className={s.nome}>
                  <b>{e.nome}</b>
                  <small>{e.series_padrao}</small>
                </span>
                <span className={s.acoes}>
                  <button type="button" aria-label="Subir" disabled={n === 0} onClick={() => mover(n, -1)}>
                    ↑
                  </button>
                  <button type="button" aria-label="Descer" disabled={n === escolhidos.length - 1} onClick={() => mover(n, 1)}>
                    ↓
                  </button>
                  <button type="button" aria-label={`Tirar ${e.nome}`} onClick={() => setEscolhidos((l) => l.filter((x) => x.id !== e.id))}>
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}

        <BuscaExercicio
          autoFocus
          jaEscolhidos={escolhidos.map((e) => e.id)}
          onEscolher={(e) => setEscolhidos((l) => (l.length >= 20 ? l : [...l, e]))}
        />

        <div className={s.rodape}>
          {erro && <p className={s.erro}>{erro}</p>}
          <button type="button" className={s.comecar} disabled={escolhidos.length === 0 || enviando} onClick={comecar}>
            {enviando
              ? "Montando…"
              : escolhidos.length === 0
                ? "Escolha os exercícios"
                : `Começar · ${escolhidos.length} exercício${escolhidos.length > 1 ? "s" : ""} →`}
          </button>
        </div>
      </div>
    </div>
  );
}

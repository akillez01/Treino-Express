"use client";

/* eslint-disable @next/next/no-img-element -- fotos estáticas da biblioteca */
import { useEffect, useState } from "react";
import { buscarExerciciosAluno, type CatalogoExercicio } from "@/lib/api";
import s from "./buscaExercicio.module.css";

/** Busca na biblioteca (~880 exercícios); entende abreviações como na ficha. */
export default function BuscaExercicio({
  onEscolher,
  jaEscolhidos = [],
  autoFocus,
}: {
  onEscolher: (e: CatalogoExercicio) => void;
  jaEscolhidos?: string[];
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<CatalogoExercicio[] | null>(null);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) {
      setRes(null);
      return;
    }
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => {
      buscarExerciciosAluno(q)
        .then((r) => vivo && setRes(r))
        .catch(() => vivo && setRes([]))
        .finally(() => vivo && setBuscando(false));
    }, 220);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className={s.busca}>
      <input
        className={s.input}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar exercício (ex.: supino, leg press, rosca)"
        aria-label="Buscar exercício"
        autoFocus={autoFocus}
      />
      {buscando && <small className={s.dica}>Buscando…</small>}
      {res && res.length === 0 && <p className={s.dica}>Nada encontrado. Tente outra palavra.</p>}
      {res && res.length > 0 && (
        <ul className={s.lista}>
          {res.map((e) => {
            const ja = jaEscolhidos.includes(e.id);
            return (
              <li key={e.id}>
                <button type="button" className={s.item} disabled={ja} onClick={() => onEscolher(e)}>
                  <span className={s.foto}>{e.imagens[0] ? <img src={e.imagens[0]} alt="" loading="lazy" /> : null}</span>
                  <span className={s.txt}>
                    <b>{e.nome}</b>
                    <small>{[e.series_padrao, e.musculos.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className={s.mais} aria-hidden>
                    {ja ? "✓" : "+"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

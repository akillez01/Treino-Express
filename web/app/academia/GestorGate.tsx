"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import GoogleSignIn from "@/app/_components/GoogleSignIn";
import {
  GESTOR_AUTH_EVENT,
  getGestorAcademia,
  getGestorToken,
  setGestorSessao,
  useGoogleLoginConfig,
} from "@/lib/api";
import s from "./gestor.module.css";

export function useGestorSessao() {
  const [sessao, setSessao] = useState<{ logado: boolean; academia: string | null } | null>(null);
  useEffect(() => {
    const ler = () => setSessao({ logado: Boolean(getGestorToken()), academia: getGestorAcademia() });
    ler();
    window.addEventListener(GESTOR_AUTH_EVENT, ler);
    window.addEventListener("storage", ler);
    return () => {
      window.removeEventListener(GESTOR_AUTH_EVENT, ler);
      window.removeEventListener("storage", ler);
    };
  }, []);
  return sessao;
}

/** Mostra o login do Google enquanto não houver sessão de gestor. Com o
 * Google desligado (ambiente de desenvolvimento), libera o painel no demo. */
export default function GestorGate({ children }: { children: ReactNode }) {
  const sessao = useGestorSessao();
  const { config, carregando } = useGoogleLoginConfig();

  if (!sessao || carregando) return <main className={s.tela} aria-busy="true" />;
  if (sessao.logado || !config?.enabled) return <>{children}</>;

  return (
    <main className={s.tela}>
      <section className={s.card}>
        <span className={s.logo} aria-hidden>
          TE
        </span>
        <h1>Painel da academia</h1>
        <p>Entre com a conta Google cadastrada como gestor da sua academia.</p>
        <GoogleSignIn
          endpoint="/v1/auth/google/gestor"
          className={s.botao}
          erroClassName={s.erro}
          onToken={(r) => setGestorSessao(r.access_token, r.academia_nome)}
        />
        <small>
          Ainda não tem acesso? Peça ao suporte do Treino Express. <Link href="/">Voltar ao início</Link>
        </small>
      </section>
    </main>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import GoogleSignIn from "./GoogleSignIn";
import {
  PAINEL_AUTH_EVENT,
  entrarDemo,
  clearPainelSessao,
  getPainelNome,
  getPainelToken,
  setPainelSessao,
  useGoogleLoginConfig,
  type PerfilPainel,
} from "@/lib/api";
import s from "./painelGate.module.css";

const TEXTOS: Record<PerfilPainel, { titulo: string; texto: string; endpoint: string }> = {
  gestor: {
    titulo: "Painel da academia",
    texto: "Entre com a conta Google cadastrada como gestor da sua academia.",
    endpoint: "/v1/auth/google/gestor",
  },
  anunciante: {
    titulo: "Painel do anunciante",
    texto: "Entre com a conta Google cadastrada para o seu comércio parceiro.",
    endpoint: "/v1/auth/google/anunciante",
  },
};

export function usePainelSessao(perfil: PerfilPainel) {
  const [sessao, setSessao] = useState<{ logado: boolean; nome: string | null } | null>(null);
  useEffect(() => {
    const ler = () => setSessao({ logado: Boolean(getPainelToken(perfil)), nome: getPainelNome(perfil) });
    ler();
    window.addEventListener(PAINEL_AUTH_EVENT, ler);
    window.addEventListener("storage", ler);
    return () => {
      window.removeEventListener(PAINEL_AUTH_EVENT, ler);
      window.removeEventListener("storage", ler);
    };
  }, [perfil]);
  return sessao;
}

export function SairPainel({ perfil }: { perfil: PerfilPainel }) {
  const sessao = usePainelSessao(perfil);
  if (!sessao?.logado) return null;
  return (
    <button type="button" className={s.sair} onClick={() => clearPainelSessao(perfil)}>
      Sair
    </button>
  );
}

/** Mostra o login do Google enquanto não houver sessão do painel. Com o
 * Google desligado (desenvolvimento), libera o painel no login demo. */
export default function PainelGate({ perfil, children }: { perfil: PerfilPainel; children: ReactNode }) {
  const sessao = usePainelSessao(perfil);
  const { config, carregando } = useGoogleLoginConfig();
  const t = TEXTOS[perfil];
  const [entrandoDemo, setEntrandoDemo] = useState(false);
  const [erroDemo, setErroDemo] = useState<string | null>(null);

  async function demo() {
    setEntrandoDemo(true);
    setErroDemo(null);
    try {
      const r = await entrarDemo(perfil);
      setPainelSessao(perfil, r.access_token, r.academia_nome ?? r.anunciante_nome);
    } catch (e) {
      setErroDemo(e instanceof Error ? e.message : "Demonstração indisponível");
      setEntrandoDemo(false);
    }
  }

  if (!sessao || carregando) return <main className={s.tela} aria-busy="true" />;
  if (sessao.logado || !config?.enabled) return <>{children}</>;

  return (
    <main className={s.tela}>
      <section className={s.card}>
        <span className={s.logo} aria-hidden>
          TE
        </span>
        <h1>{t.titulo}</h1>
        <p>{t.texto}</p>
        <GoogleSignIn
          endpoint={t.endpoint}
          className={s.botao}
          erroClassName={s.erro}
          onToken={(r) => setPainelSessao(perfil, r.access_token, r.academia_nome ?? r.anunciante_nome)}
        />
        {config.demo && (
          <>
            <div className={s.ou}>
              <span>ou</span>
            </div>
            <button type="button" className={s.demo} onClick={demo} disabled={entrandoDemo}>
              {entrandoDemo ? "Abrindo…" : "Ver demonstração"}
            </button>
            <small>Painel de exemplo, só para visualizar. Nada é alterado.</small>
            {erroDemo && <p className={s.erro}>{erroDemo}</p>}
          </>
        )}
        <small>
          Ainda não tem acesso? Peça ao suporte do Treino Express. <Link href="/">Voltar ao início</Link>
        </small>
      </section>
    </main>
  );
}

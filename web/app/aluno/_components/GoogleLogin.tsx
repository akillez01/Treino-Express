"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AUTH_EVENT, clearAppToken, entrarDemo, getAppToken, setAppToken, useGoogleLoginConfig } from "@/lib/api";
import GoogleSignIn from "@/app/_components/GoogleSignIn";
import s from "../aluno.module.css";

export default function GoogleLogin(): React.ReactElement | null {
  const router = useRouter();
  const { config } = useGoogleLoginConfig();
  const [autenticado, setAutenticado] = useState(false);
  const [entrandoDemo, setEntrandoDemo] = useState(false);
  const [erroDemo, setErroDemo] = useState<string | null>(null);

  async function demo() {
    setEntrandoDemo(true);
    setErroDemo(null);
    try {
      setAppToken((await entrarDemo("aluno")).access_token);
    } catch (e) {
      setErroDemo(e instanceof Error ? e.message : "Demonstração indisponível");
    } finally {
      setEntrandoDemo(false);
    }
  }

  useEffect(() => {
    const atualizar = () => setAutenticado(Boolean(getAppToken()));
    atualizar();
    window.addEventListener(AUTH_EVENT, atualizar);
    return () => window.removeEventListener(AUTH_EVENT, atualizar);
  }, []);

  if (!config?.enabled) return null;
  if (autenticado) {
    return (
      <div className={s.loginRow}>
        <span className={s.loginHint}>Conta Treino Express conectada</span>
        <button type="button" className={s.logout} onClick={clearAppToken}>
          Sair
        </button>
      </div>
    );
  }
  return (
    <div className={s.loginCard}>
      <strong>Entre para acessar seu treino</strong>
      <span className={s.loginHint}>Use sua conta Google. No primeiro acesso seu cadastro é criado.</span>
      <GoogleSignIn
        endpoint="/v1/auth/google"
        className={s.googleButton}
        erroClassName={s.loginError}
        onToken={(r) => {
          setAppToken(r.access_token);
          router.push("/aluno");
        }}
      />
      {config.demo && (
        <>
          <button type="button" className={s.demoBtn} onClick={demo} disabled={entrandoDemo}>
            {entrandoDemo ? "Abrindo…" : "Ver demonstração do app"}
          </button>
          {erroDemo && <p className={s.loginError}>{erroDemo}</p>}
        </>
      )}
      <small>O login do Google é da conta Treino Express. Spotify Connect é separado.</small>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AUTH_EVENT, clearAppToken, getAppToken, setAppToken, useGoogleLoginConfig } from "@/lib/api";
import GoogleSignIn from "@/app/_components/GoogleSignIn";
import s from "../aluno.module.css";

export default function GoogleLogin(): React.ReactElement | null {
  const router = useRouter();
  const { config } = useGoogleLoginConfig();
  const [autenticado, setAutenticado] = useState(false);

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
      <small>O login do Google é da conta Treino Express. Spotify Connect é separado.</small>
    </div>
  );
}

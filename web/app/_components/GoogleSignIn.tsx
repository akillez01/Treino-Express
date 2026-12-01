"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE, useGoogleLoginConfig } from "@/lib/api";

type GoogleCredentialResponse = { credential: string };
type GoogleButtonOptions = {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  width?: number;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: { client_id: string; callback(response: GoogleCredentialResponse): void }): void;
          renderButton(element: HTMLElement, options: GoogleButtonOptions): void;
          cancel(): void;
        };
      };
    };
  }
}

export type LoginResposta = {
  access_token: string;
  academia_id?: string;
  academia_nome?: string | null;
  anunciante_nome?: string | null;
};

function loadGoogleScript(onReady: () => void): () => void {
  if (window.google?.accounts?.id) {
    onReady();
    return () => {};
  }
  const existing = document.querySelector<HTMLScriptElement>("#google-gis-script");
  if (existing) {
    existing.addEventListener("load", onReady);
    return () => existing.removeEventListener("load", onReady);
  }
  const script = document.createElement("script");
  script.id = "google-gis-script";
  script.src = "https://accounts.google.com/gsi/client";
  script.async = true;
  script.defer = true;
  script.onload = onReady;
  document.head.appendChild(script);
  return () => {
    script.onload = null;
  };
}

/** Botão oficial do Google que troca a credencial por um token em `endpoint`. */
export default function GoogleSignIn({
  endpoint,
  onToken,
  className,
  erroClassName,
}: {
  endpoint: string;
  onToken: (resposta: LoginResposta) => void;
  className?: string;
  erroClassName?: string;
}) {
  const { config, carregando } = useGoogleLoginConfig();
  const ref = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!config?.enabled || !ref.current) return;
    let ativo = true;
    const ready = () => {
      if (!ativo || !ref.current || !window.google) return;
      ref.current.replaceChildren();
      window.google.accounts.id.initialize({
        client_id: config.client_id,
        callback: async ({ credential }) => {
          setErro(null);
          try {
            const response = await fetch(`${API_BASE}${endpoint}`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ credential }),
            });
            const body = (await response.json().catch(() => ({}))) as Partial<LoginResposta> & {
              detail?: string;
            };
            if (!response.ok || !body.access_token) {
              throw new Error(body.detail || "Não foi possível entrar com Google.");
            }
            onTokenRef.current(body as LoginResposta);
          } catch (error) {
            setErro(
              error instanceof TypeError
                ? "Não foi possível falar com o servidor. Tente de novo em alguns segundos."
                : error instanceof Error
                  ? error.message
                  : "Falha no login com Google.",
            );
          }
        },
      });
      window.google.accounts.id.renderButton(ref.current, {
        theme: "outline",
        size: "large",
        text: "signin_with",
        shape: "pill",
        width: 280,
      });
    };
    const remover = loadGoogleScript(ready);
    return () => {
      ativo = false;
      remover();
    };
  }, [config, endpoint]);

  if (carregando) return <p className={erroClassName}>Carregando login…</p>;
  if (!config?.enabled) return <p className={erroClassName}>Login com Google indisponível no servidor.</p>;
  return (
    <>
      <div ref={ref} className={className} />
      {erro && (
        <p className={erroClassName} role="alert">
          {erro}
        </p>
      )}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { trocarCodigoSpotify } from "@/lib/api";
import {
  SPOTIFY_AUTH_EVENT,
  SPOTIFY_REDIRECT_URI_KEY,
  SPOTIFY_STATE_KEY,
  SPOTIFY_VERIFIER_KEY,
  iniciarLoginSpotify,
  salvarTokensSpotify,
  spotifyStore,
} from "../../_components/SpotifyConnect";

const CONCLUINDO = "Concluindo conexão com o Spotify…";

function mensagemDeErro(error: string): string {
  if (error === "access_denied") return "Você cancelou a conexão com o Spotify.";
  return `O Spotify recusou a conexão (${error}).`;
}

export default function SpotifyCallbackPage() {
  const [message, setMessage] = useState(CONCLUINDO);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let ativo = true;
    async function finish() {
      const params = new URLSearchParams(window.location.search);
      const error = params.get("error");
      if (error) throw new Error(mensagemDeErro(error));
      const state = params.get("state");
      const expectedState = spotifyStore.get(SPOTIFY_STATE_KEY);
      const verifier = spotifyStore.get(SPOTIFY_VERIFIER_KEY);
      if (!state || !expectedState || state !== expectedState || !verifier) {
        throw new Error("A conexão expirou ou foi aberta em outro navegador. Tente de novo.");
      }
      const code = params.get("code");
      if (!code) throw new Error("O Spotify não retornou um código de autorização.");
      const redirectUri =
        spotifyStore.get(SPOTIFY_REDIRECT_URI_KEY) || `${window.location.origin}/aluno/spotify/callback`;

      const token = await trocarCodigoSpotify(code, verifier, redirectUri);
      salvarTokensSpotify(token);
      spotifyStore.remove(SPOTIFY_STATE_KEY);
      spotifyStore.remove(SPOTIFY_VERIFIER_KEY);
      window.dispatchEvent(new Event(SPOTIFY_AUTH_EVENT));
      window.location.replace("/aluno");
    }

    finish().catch((err: unknown) => {
      spotifyStore.remove(SPOTIFY_STATE_KEY);
      spotifyStore.remove(SPOTIFY_VERIFIER_KEY);
      if (ativo) setMessage(err instanceof Error ? err.message : "Não foi possível conectar ao Spotify.");
    });
    return () => {
      ativo = false;
    };
  }, []);

  async function tentarDeNovo() {
    setRetrying(true);
    try {
      await iniciarLoginSpotify();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Não foi possível iniciar o login do Spotify.");
      setRetrying(false);
    }
  }

  const falhou = message !== CONCLUINDO;
  return (
    <main style={{ padding: "32px 16px", maxWidth: 420, margin: "0 auto", textAlign: "center" }}>
      <p style={{ lineHeight: 1.5 }}>{message}</p>
      {falhou && (
        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16 }}>
          <button
            type="button"
            onClick={tentarDeNovo}
            disabled={retrying}
            style={{
              minHeight: 42,
              padding: "0 18px",
              border: 0,
              borderRadius: 12,
              background: "var(--accent)",
              color: "var(--accent-on)",
              fontWeight: 800,
            }}
          >
            {retrying ? "Abrindo…" : "Tentar de novo"}
          </button>
          <a
            href="/aluno"
            style={{ display: "grid", placeItems: "center", padding: "0 18px", color: "var(--ink-66)" }}
          >
            Voltar ao treino
          </a>
        </div>
      )}
    </main>
  );
}

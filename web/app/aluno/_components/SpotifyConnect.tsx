"use client";

import { useEffect, useState } from "react";
import { spotifyConfig } from "@/lib/api";

export const SPOTIFY_ACCESS_TOKEN_KEY = "treino-express:spotify-access-token";
export const SPOTIFY_REFRESH_TOKEN_KEY = "treino-express:spotify-refresh-token";
export const SPOTIFY_EXPIRES_AT_KEY = "treino-express:spotify-expires-at";
export const SPOTIFY_VERIFIER_KEY = "treino-express:spotify-pkce-verifier";
export const SPOTIFY_STATE_KEY = "treino-express:spotify-oauth-state";
export const SPOTIFY_REDIRECT_URI_KEY = "treino-express:spotify-redirect-uri";
export const SPOTIFY_AUTH_EVENT = "treino-express:spotify-auth";

const ALL_KEYS = [
  SPOTIFY_ACCESS_TOKEN_KEY,
  SPOTIFY_REFRESH_TOKEN_KEY,
  SPOTIFY_EXPIRES_AT_KEY,
  SPOTIFY_VERIFIER_KEY,
  SPOTIFY_STATE_KEY,
  SPOTIFY_REDIRECT_URI_KEY,
];

// localStorage (e não sessionStorage): no celular o Spotify costuma devolver o
// login em outra aba, e o verificador PKCE/state precisa estar lá.
export const spotifyStore = {
  get(key: string): string | null {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      sessionStorage.setItem(key, value);
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* storage bloqueado */
    }
  },
};

export function salvarTokensSpotify(token: {
  access_token: string;
  refresh_token?: string | null;
  expires_in: number;
}) {
  spotifyStore.set(SPOTIFY_ACCESS_TOKEN_KEY, token.access_token);
  if (token.refresh_token) spotifyStore.set(SPOTIFY_REFRESH_TOKEN_KEY, token.refresh_token);
  spotifyStore.set(SPOTIFY_EXPIRES_AT_KEY, String(Date.now() + token.expires_in * 1000));
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function randomUrlSafe(bytes = 32): string {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return base64Url(data);
}

async function challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export function spotifyConnected(): boolean {
  return Boolean(spotifyStore.get(SPOTIFY_ACCESS_TOKEN_KEY));
}

export function clearSpotifySession() {
  if (typeof window === "undefined") return;
  for (const key of ALL_KEYS) spotifyStore.remove(key);
  window.dispatchEvent(new Event(SPOTIFY_AUTH_EVENT));
}

/** Leva o aluno à tela de login do Spotify (Authorization Code + PKCE). */
export async function iniciarLoginSpotify(): Promise<void> {
  const spotify = await spotifyConfig();
  if (!spotify.configured || !spotify.client_id) {
    throw new Error("Spotify não está configurado neste servidor.");
  }
  const verifier = randomUrlSafe(64);
  const state = randomUrlSafe(32);
  spotifyStore.set(SPOTIFY_VERIFIER_KEY, verifier);
  spotifyStore.set(SPOTIFY_STATE_KEY, state);
  spotifyStore.set(SPOTIFY_REDIRECT_URI_KEY, spotify.redirect_uri);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: spotify.client_id,
    redirect_uri: spotify.redirect_uri,
    code_challenge_method: "S256",
    code_challenge: await challenge(verifier),
    scope: spotify.scopes,
    state,
  });
  window.location.assign(`${spotify.authorize_url}?${params.toString()}`);
}

export function useSpotifyConnected(): boolean {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const update = () => setConnected(spotifyConnected());
    update();
    window.addEventListener(SPOTIFY_AUTH_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(SPOTIFY_AUTH_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return connected;
}

export default function SpotifyConnect({ className }: { className?: string }) {
  const connected = useSpotifyConnected();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      await iniciarLoginSpotify();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível iniciar o login do Spotify.");
      setBusy(false);
    }
  }

  if (connected) {
    return (
      <button type="button" className={className} onClick={clearSpotifySession}>
        Sair
      </button>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={connect}
      disabled={busy}
      title={error ?? undefined}
      aria-describedby={error ? "spotify-connect-erro" : undefined}
    >
      {busy ? "Abrindo…" : error ? "Tentar de novo" : "Conectar"}
      {error && (
        <span id="spotify-connect-erro" className="sr-only">
          {error}
        </span>
      )}
    </button>
  );
}

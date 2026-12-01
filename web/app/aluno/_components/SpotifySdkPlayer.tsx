"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { renovarTokenSpotify, spotifyConfig, spotifyPlayback } from "@/lib/api";
import { type SpotifySelection } from "../jukebox/SpotifyPlayer";
import SpotifyConnect, {
  SPOTIFY_ACCESS_TOKEN_KEY,
  SPOTIFY_EXPIRES_AT_KEY,
  SPOTIFY_REFRESH_TOKEN_KEY,
  salvarTokensSpotify,
  spotifyStore,
  useSpotifyConnected,
} from "./SpotifyConnect";
import s from "./miniPlayer.module.css";

type SpotifySdkPlayer = {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  previousTrack: () => Promise<void>;
  nextTrack: () => Promise<void>;
  togglePlay: () => Promise<void>;
  addListener: (event: string, callback: (payload: unknown) => void) => boolean;
  removeListener: (event: string, callback: (payload: unknown) => void) => boolean;
};

type SpotifySdk = {
  Player: new (options: {
    name: string;
    volume: number;
    getOAuthToken: (callback: (token: string) => void) => void;
  }) => SpotifySdkPlayer;
};

declare global {
  interface Window {
    Spotify?: SpotifySdk;
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

const SDK_READY_EVENT = "treino-express:spotify-sdk-ready";
const SDK_URL = "https://sdk.scdn.co/spotify-player.js";

async function currentToken(): Promise<string> {
  const token = spotifyStore.get(SPOTIFY_ACCESS_TOKEN_KEY);
  const expires = Number(spotifyStore.get(SPOTIFY_EXPIRES_AT_KEY) || 0);
  if (token && expires > Date.now() + 30_000) return token;
  return renovar();
}

async function renovar(): Promise<string> {
  const refresh = spotifyStore.get(SPOTIFY_REFRESH_TOKEN_KEY);
  if (!refresh) throw new Error("Sessão do Spotify expirou. Conecte de novo.");
  const renewed = await renovarTokenSpotify(refresh);
  salvarTokensSpotify(renewed);
  return renewed.access_token;
}

async function playbackWithRefresh(path: string, body?: object) {
  let response = await spotifyPlayback(await currentToken(), body ?? null, "PUT", path);
  if (response.status === 401) {
    response = await spotifyPlayback(await renovar(), body ?? null, "PUT", path);
  }
  if (response.status === 403) {
    throw new Error("Sua conta Spotify não pode tocar aqui: precisa ser Premium e estar liberada no app.");
  }
  if (!response.ok && response.status !== 204) {
    throw new Error(`Spotify não iniciou a reprodução (${response.status}).`);
  }
}

const SDK_ERRORS: Record<string, string> = {
  account_error: "O player completo exige Spotify Premium.",
  authentication_error: "Sessão do Spotify inválida. Conecte de novo.",
  initialization_error: "Este navegador não suporta o player do Spotify.",
  playback_error: "O Spotify não conseguiu tocar esta faixa.",
};

function ensureSdk() {
  if (typeof window === "undefined") return;
  if (window.Spotify) {
    window.dispatchEvent(new Event(SDK_READY_EVENT));
    return;
  }
  const existing = document.querySelector<HTMLScriptElement>('script[data-treino-express-spotify-sdk="true"]');
  if (!existing) {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.dataset.treinoExpressSpotifySdk = "true";
    document.body.appendChild(script);
  }
  const previous = window.onSpotifyWebPlaybackSDKReady;
  window.onSpotifyWebPlaybackSDKReady = () => {
    previous?.();
    window.dispatchEvent(new Event(SDK_READY_EVENT));
  };
}

export default function SpotifySdkPlayer({
  selection,
}: {
  selection: SpotifySelection | null;
}) {
  const playerRef = useRef<SpotifySdkPlayer | null>(null);
  const deviceRef = useRef<string | null>(null);
  const connected = useSpotifyConnected();
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [podeConectar, setPodeConectar] = useState(false);

  useEffect(() => {
    spotifyConfig()
      .then((c) => setPodeConectar(Boolean(c.connect_enabled)))
      .catch(() => setPodeConectar(false));
  }, []);

  useEffect(() => {
    if (!connected) {
      playerRef.current?.disconnect();
      playerRef.current = null;
      deviceRef.current = null;
      setReady(false);
      setErro(null);
      return;
    }
    ensureSdk();
    const update = () => setSdkReady(Boolean(window.Spotify));
    window.addEventListener(SDK_READY_EVENT, update);
    update();
    return () => window.removeEventListener(SDK_READY_EVENT, update);
  }, [connected]);

  useEffect(() => {
    if (!connected || !sdkReady || !window.Spotify || playerRef.current) return;
    const player = new window.Spotify.Player({
      name: "Treino Express",
      volume: 0.8,
      getOAuthToken: (callback) => {
        currentToken()
          .then(callback)
          .catch((err: unknown) => {
            setErro(err instanceof Error ? err.message : "Sessão do Spotify expirou.");
            callback("");
          });
      },
    });
    const onReady = (payload: unknown) => {
      const id = (payload as { device_id?: unknown })?.device_id;
      if (typeof id === "string") {
        deviceRef.current = id;
        setReady(true);
        setErro(null);
      }
    };
    const onNotReady = () => {
      deviceRef.current = null;
      setReady(false);
    };
    const onState = (payload: unknown) => {
      const state = payload as { paused?: boolean } | null;
      if (typeof state?.paused === "boolean") setPaused(state.paused);
    };
    const listeners: Array<[string, (payload: unknown) => void]> = [
      ["ready", onReady],
      ["not_ready", onNotReady],
      ["player_state_changed", onState],
    ];
    for (const evento of Object.keys(SDK_ERRORS)) {
      listeners.push([evento, () => setErro(SDK_ERRORS[evento])]);
    }
    for (const [evento, fn] of listeners) player.addListener(evento, fn);
    playerRef.current = player;
    player.connect().catch(() => setErro("Não foi possível conectar ao player do Spotify."));
    return () => {
      player.disconnect();
      playerRef.current = null;
      deviceRef.current = null;
    };
  }, [connected, sdkReady]);

  useEffect(() => {
    if (!connected || !selection || !deviceRef.current) return;
    const device = deviceRef.current;
    const body =
      selection.tipo === "track"
        ? { uris: [`spotify:track:${selection.id}`] }
        : { context_uri: `spotify:${selection.tipo}:${selection.id}` };
    playbackWithRefresh(`/v1/me/player/play?device_id=${encodeURIComponent(device)}`, body).catch((err: unknown) => {
      if (err instanceof Error) setErro(err.message);
    });
  }, [connected, selection, ready]);

  async function control(action?: () => Promise<void>) {
    if (!action) return;
    try {
      await action();
    } catch (err) {
      if (err instanceof Error) setErro(err.message);
    }
  }

  const titulo = selection?.titulo || (connected ? "Escolha uma música" : "Música do treino");
  const sub = connected ? (ready ? (paused ? "Pausado" : "Tocando") : "Conectando…") : "Spotify";
  const embedUrl = selection
    ? `https://open.spotify.com/embed/${selection.tipo}/${encodeURIComponent(selection.id)}?utm_source=generator&theme=0`
    : null;
  const player = playerRef.current;
  const linkSpotify = selection
    ? `https://open.spotify.com/${selection.tipo}/${encodeURIComponent(selection.id)}`
    : "https://open.spotify.com";

  return (
    <section className={s.mini} aria-label="Player do Spotify">
      <div className={s.row}>
        <button
          type="button"
          className={s.info}
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-controls="spotify-mini-detalhes"
        >
          <span className={`${s.logo} ${connected && ready && !paused ? s.logoOn : ""}`} aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className={s.texts}>
            <span className={s.sub}>{sub}</span>
            <span className={s.title}>{titulo}</span>
          </span>
          <span className={`${s.chev} ${aberto ? s.chevOpen : ""}`} aria-hidden>
            ▾
          </span>
        </button>

        {connected ? (
          <div className={s.controls}>
            <button type="button" aria-label="Anterior" disabled={!ready} onClick={() => control(player?.previousTrack.bind(player))}>
              ⏮
            </button>
            <button
              type="button"
              className={s.play}
              aria-label={paused ? "Tocar" : "Pausar"}
              disabled={!ready}
              onClick={() => control(player?.togglePlay.bind(player))}
            >
              {paused ? "▶" : "❚❚"}
            </button>
            <button type="button" aria-label="Próxima" disabled={!ready} onClick={() => control(player?.nextTrack.bind(player))}>
              ⏭
            </button>
          </div>
        ) : podeConectar ? (
          <SpotifyConnect className={s.connect} />
        ) : selection ? (
          <a className={s.connect} href={linkSpotify} target="_blank" rel="noopener noreferrer">
            Abrir no Spotify ↗
          </a>
        ) : (
          <Link className={s.connect} href="/aluno/jukebox">
            Escolher
          </Link>
        )}
      </div>

      {erro && !aberto && (
        <p className={s.erro} role="status">
          {erro}
        </p>
      )}

      {aberto && (
        <div id="spotify-mini-detalhes" className={s.body}>
          {!connected && embedUrl && (
            <iframe
              src={embedUrl}
              title={`Prévia de ${titulo} no Spotify`}
              className={s.embed}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
            />
          )}
          {erro && <p className={s.erro}>{erro}</p>}
          <p className={s.note}>
            {connected
              ? "Tocando neste aparelho pelo Spotify. O player completo exige Premium."
              : podeConectar
                ? "Sem conectar, toca só a prévia. Conecte o Spotify Premium para ouvir as faixas completas."
                : "Aqui toca a prévia. Para ouvir completo, toque em “Abrir no Spotify”: a música segue tocando no app do Spotify enquanto você treina."}
          </p>
          <div className={s.bodyFoot}>
            <Link href="/aluno/jukebox">Abrir biblioteca</Link>
            {connected && <SpotifyConnect className={s.sair} />}
          </div>
        </div>
      )}
    </section>
  );
}

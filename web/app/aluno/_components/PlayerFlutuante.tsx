"use client";

/* eslint-disable @next/next/no-img-element -- capas vêm do CDN do Spotify */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTH_EVENT,
  bibliotecaJukebox,
  getAppToken,
  playlistsBiblioteca,
  resolverLinkSpotify,
  type FaixaBiblioteca,
  type PlaylistBiblioteca,
} from "@/lib/api";
import {
  lerSelecaoSpotify,
  selecionarDeLink,
  selecionarFaixaSpotify,
  selecionarPlaylistSpotify,
  type SpotifySelection,
} from "../jukebox/SpotifyPlayer";
import s from "./playerFlutuante.module.css";

// Spotify iFrame API (player incorporado oficial): não usa a Web API do
// aluno, então não depende de cota nem de login no nosso app.
type EmbedController = {
  loadUri: (uri: string) => void;
  play: () => void;
  togglePlay: () => void;
  addListener: (evento: string, fn: (e: { data: { isPaused?: boolean } }) => void) => void;
};
type IFrameAPI = {
  createController: (
    el: HTMLElement,
    opts: { uri: string; width?: string | number; height?: number },
    pronto: (c: EmbedController) => void,
  ) => void;
};

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void;
    __treinoSpotifyIframeApi?: Promise<IFrameAPI>;
  }
}

const SELECTION_EVENT = "treino-express:spotify-selection";

function carregarIframeApi(): Promise<IFrameAPI> {
  if (window.__treinoSpotifyIframeApi) return window.__treinoSpotifyIframeApi;
  window.__treinoSpotifyIframeApi = new Promise<IFrameAPI>((resolve, reject) => {
    window.onSpotifyIframeApiReady = (api) => resolve(api);
    const script = document.createElement("script");
    script.src = "https://open.spotify.com/embed/iframe-api/v1";
    script.async = true;
    script.onerror = () => reject(new Error("Não foi possível carregar o player do Spotify."));
    document.body.appendChild(script);
  });
  return window.__treinoSpotifyIframeApi;
}

const uriDe = (sel: SpotifySelection) => `spotify:${sel.tipo}:${sel.id}`;

function useLogado() {
  const [logado, setLogado] = useState(false);
  useEffect(() => {
    const ler = () => setLogado(Boolean(getAppToken()));
    ler();
    window.addEventListener(AUTH_EVENT, ler);
    return () => window.removeEventListener(AUTH_EVENT, ler);
  }, []);
  return logado;
}

export default function PlayerFlutuante() {
  const logado = useLogado();
  const [sel, setSel] = useState<SpotifySelection | null>(null);
  const [aberto, setAberto] = useState(false);
  const [tocando, setTocando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [biblio, setBiblio] = useState<{ playlists: PlaylistBiblioteca[]; faixas: FaixaBiblioteca[] } | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<EmbedController | null>(null);
  const tocarAoCarregar = useRef(false);
  const [link, setLink] = useState("");
  const [erroLink, setErroLink] = useState<string | null>(null);

  // seleção atual (salva no aparelho) e trocas feitas na Jukebox
  useEffect(() => {
    setSel(lerSelecaoSpotify());
    const trocar = (ev: Event) => {
      const detalhe = (ev as CustomEvent<SpotifySelection>).detail;
      if (detalhe?.id) setSel(detalhe);
    };
    window.addEventListener(SELECTION_EVENT, trocar);
    return () => window.removeEventListener(SELECTION_EVENT, trocar);
  }, []);

  // cria o player uma vez, quando já existe algo para tocar
  useEffect(() => {
    if (!logado || !sel || ctrlRef.current || !hostRef.current) return;
    let vivo = true;
    const alvo = document.createElement("div");
    hostRef.current.replaceChildren(alvo);
    carregarIframeApi()
      .then((api) => {
        if (!vivo) return;
        api.createController(alvo, { uri: uriDe(sel), width: "100%", height: 152 }, (c) => {
          ctrlRef.current = c;
          c.addListener("playback_update", (e) => setTocando(e.data.isPaused === false));
          c.addListener("ready", () => {
            if (tocarAoCarregar.current) {
              tocarAoCarregar.current = false;
              c.play();
            }
          });
        });
      })
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : "Player indisponível"));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o controle é criado uma única vez
  }, [logado, Boolean(sel)]);

  // trocou a música: carrega no mesmo player, sem recriar
  const ultimaUri = useRef<string | null>(null);
  useEffect(() => {
    if (!sel) return;
    const uri = uriDe(sel);
    if (ultimaUri.current === null) {
      ultimaUri.current = uri;
      return;
    }
    if (uri === ultimaUri.current) return;
    ultimaUri.current = uri;
    const c = ctrlRef.current;
    if (c) {
      c.loadUri(uri);
      c.play();
    } else {
      tocarAoCarregar.current = true;
    }
  }, [sel]);

  // biblioteca do aluno: carrega na primeira vez que o painel abre
  useEffect(() => {
    if (!aberto || biblio || !logado) return;
    Promise.all([playlistsBiblioteca(), bibliotecaJukebox()])
      .then(([p, f]) => setBiblio({ playlists: p.playlists, faixas: f.faixas }))
      .catch(() => setBiblio({ playlists: [], faixas: [] }));
  }, [aberto, biblio, logado]);

  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aberto]);

  const alternar = useCallback(() => {
    if (!ctrlRef.current) {
      setAberto(true);
      return;
    }
    ctrlRef.current.togglePlay();
  }, []);

  if (!logado) return null;

  const linkApp = sel ? `https://open.spotify.com/${sel.tipo}/${encodeURIComponent(sel.id)}` : "https://open.spotify.com";

  return (
    <>
      <div className={s.fab} data-tocando={tocando || undefined}>
        {sel && (
          <button type="button" className={s.fabPlay} onClick={alternar} aria-label={tocando ? "Pausar música" : "Tocar música"}>
            {tocando ? "❚❚" : "▶"}
          </button>
        )}
        <button
          type="button"
          className={s.fabAbrir}
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-controls="player-flutuante"
          aria-label="Música do treino"
        >
          <span className={s.eq} aria-hidden>
            <i />
            <i />
            <i />
          </span>
          {sel?.titulo && <span className={s.fabTitulo}>{sel.titulo}</span>}
        </button>
      </div>

      {aberto && <div className={s.fundo} onClick={() => setAberto(false)} aria-hidden />}

      {/* sempre montado: fechar o painel não para a música */}
      <section
        id="player-flutuante"
        className={`${s.painel} ${aberto ? s.painelAberto : ""}`}
        aria-label="Player do Spotify"
        aria-hidden={!aberto}
        inert={!aberto}
      >
        <div className={s.topo}>
          <b>Música do treino</b>
          <button type="button" className={s.fechar} onClick={() => setAberto(false)} aria-label="Fechar player">
            ✕
          </button>
        </div>

        <div ref={hostRef} className={s.embed}>
          {!sel && <p className={s.vazio}>Escolha uma playlist ou música abaixo para começar.</p>}
        </div>
        {erro && <p className={s.erro}>{erro}</p>}
        <p className={s.dica}>
          Toca a música inteira se você estiver logado no Spotify neste navegador; sem login, só a prévia.{" "}
          <a href="https://accounts.spotify.com/login" target="_blank" rel="noopener noreferrer">
            Entrar no Spotify
          </a>{" "}
          ·{" "}
          <a href={linkApp} target="_blank" rel="noopener noreferrer">
            Abrir no app
          </a>
        </p>

        <form
          className={s.colar}
          onSubmit={async (ev) => {
            ev.preventDefault();
            setErroLink(null);
            if (selecionarDeLink(link, "Do seu Spotify")) {
              setLink("");
              return;
            }
            // link curto do app (spotify.link/…): o servidor descobre o destino
            if (/spotify\.link|spoti\.fi|spotify\.app\.link/.test(link)) {
              try {
                const r = await resolverLinkSpotify(link.trim());
                selecionarDeLink(`https://open.spotify.com/${r.tipo}/${r.id}`, "Do seu Spotify");
                setLink("");
                return;
              } catch (e) {
                setErroLink(e instanceof Error ? e.message : "Não consegui abrir esse link.");
                return;
              }
            }
            setErroLink("Cole um link de playlist, música ou álbum do Spotify.");
          }}
        >
          <label htmlFor="link-spotify">Suas playlists do Spotify</label>
          <div>
            <input
              id="link-spotify"
              value={link}
              onChange={(ev) => setLink(ev.target.value)}
              placeholder="Cole o link (Compartilhar → Copiar link)"
              inputMode="url"
              autoComplete="off"
            />
            <button type="submit" disabled={!link.trim()}>
              Tocar
            </button>
          </div>
          {erroLink && <small className={s.erro}>{erroLink}</small>}
        </form>

        {biblio && biblio.playlists.length > 0 && (
          <>
            <h3 className={s.secao}>Suas playlists</h3>
            <div className={s.playlists}>
              {biblio.playlists.map((p) => (
                <button
                  key={p.spotify_id}
                  type="button"
                  className={`${s.playlist} ${sel?.id === p.spotify_id ? s.atual : ""}`}
                  onClick={() => selecionarPlaylistSpotify(p.spotify_id, p.name)}
                >
                  {p.cover_url ? <img src={p.cover_url} alt="" /> : <span aria-hidden>♪</span>}
                  <small>{p.name}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {biblio && biblio.faixas.length > 0 && (
          <>
            <h3 className={s.secao}>Suas músicas</h3>
            <ul className={s.faixas}>
              {biblio.faixas.slice(0, 8).map((f) => (
                <li key={f.spotify_id}>
                  <button
                    type="button"
                    className={`${s.faixa} ${sel?.id === f.spotify_id ? s.atual : ""}`}
                    onClick={() => selecionarFaixaSpotify(f.spotify_id, `${f.titulo} · ${f.artista}`)}
                  >
                    {f.capa_url ? <img src={f.capa_url} alt="" /> : <span aria-hidden>♪</span>}
                    <span>
                      <b>{f.titulo}</b>
                      <small>{f.artista}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {biblio && biblio.playlists.length === 0 && biblio.faixas.length === 0 && (
          <p className={s.vazio}>Você ainda não salvou músicas. Busque na Jukebox e salve as favoritas.</p>
        )}
        <Link href="/aluno/jukebox" className={s.buscar} onClick={() => setAberto(false)}>
          Buscar músicas e playlists →
        </Link>
      </section>
    </>
  );
}

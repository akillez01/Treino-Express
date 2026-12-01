"use client";

import { useEffect, useState } from "react";
import { spotifyConfig } from "@/lib/api";
import PlayerFlutuante from "./PlayerFlutuante";
import SpotifySdkPlayer from "./SpotifySdkPlayer";
import { useSpotifyConnected } from "./SpotifyConnect";
import { lerSelecaoSpotify, type SpotifySelection } from "../jukebox/SpotifyPlayer";

const SELECTION_EVENT = "treino-express:spotify-selection";

/** Player flutuante (player incorporado do Spotify) para todos; a barra com o
 * player completo só aparece para contas já conectadas ou se o "Conectar
 * Spotify" estiver liberado no servidor (cota do Spotify limitada a 5 contas). */
export default function SpotifyGlobalPlayer() {
  const conectado = useSpotifyConnected();
  const [conectarLiberado, setConectarLiberado] = useState(false);
  const [selection, setSelection] = useState<SpotifySelection | null>(null);

  useEffect(() => {
    spotifyConfig()
      .then((c) => setConectarLiberado(Boolean(c.connect_enabled)))
      .catch(() => setConectarLiberado(false));
    setSelection(lerSelecaoSpotify());
    const atualizar = (event: Event) => {
      const detail = (event as CustomEvent<SpotifySelection>).detail;
      if (detail?.id) setSelection(detail);
    };
    window.addEventListener(SELECTION_EVENT, atualizar);
    return () => window.removeEventListener(SELECTION_EVENT, atualizar);
  }, []);

  if (conectado || conectarLiberado) return <SpotifySdkPlayer selection={selection} />;
  return <PlayerFlutuante />;
}

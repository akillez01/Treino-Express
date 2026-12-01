"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const API_DEFAULT =
  process.env.NODE_ENV === "production"
    ? "https://treino-express-api.onrender.com"
    : "http://127.0.0.1:8000";

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? API_DEFAULT).replace(/\/$/, "");

export type Perfil = "aluno" | "gestor" | "anunciante";

export type GoogleConfig = {
  enabled: boolean;
  client_id: string;
  hosted_domain: string;
  demo?: boolean;
};

export const APP_TOKEN_KEY = "treino-express-app-token";
export const AUTH_EVENT = "treino-express-auth";

// Tokens de painel continuam em memória. O do aluno fica no localStorage para
// sobreviver à volta do login do Spotify, que no celular costuma abrir outra aba.
const tokens: Partial<Record<Perfil, string>> = {};
let googleConfigPromise: Promise<GoogleConfig> | null = null;

function lerStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getAppToken(): string | null {
  if (typeof window === "undefined") return null;
  return lerStorage(APP_TOKEN_KEY);
}

export function setAppToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(APP_TOKEN_KEY, token);
  } catch {
    window.sessionStorage.setItem(APP_TOKEN_KEY, token);
  }
  tokens.aluno = token;
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export type PerfilPainel = "gestor" | "anunciante";
export const PAINEL_AUTH_EVENT = "treino-express-painel-auth";
const painelKey = (perfil: PerfilPainel, campo: "token" | "nome") => `treino-express-${perfil}-${campo}`;

export function getPainelToken(perfil: PerfilPainel): string | null {
  if (typeof window === "undefined") return null;
  return tokens[perfil] ?? lerStorage(painelKey(perfil, "token"));
}

export function getPainelNome(perfil: PerfilPainel): string | null {
  if (typeof window === "undefined") return null;
  return lerStorage(painelKey(perfil, "nome"));
}

export function setPainelSessao(perfil: PerfilPainel, token: string, nome?: string | null): void {
  try {
    window.localStorage.setItem(painelKey(perfil, "token"), token);
    if (nome) window.localStorage.setItem(painelKey(perfil, "nome"), nome);
  } catch {
    /* storage bloqueado: segue só em memória */
  }
  tokens[perfil] = token;
  window.dispatchEvent(new Event(PAINEL_AUTH_EVENT));
}

export function clearPainelSessao(perfil: PerfilPainel): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(painelKey(perfil, "token"));
    window.localStorage.removeItem(painelKey(perfil, "nome"));
  } catch {
    /* storage bloqueado */
  }
  delete tokens[perfil];
  window.dispatchEvent(new Event(PAINEL_AUTH_EVENT));
}

export function clearAppToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(APP_TOKEN_KEY);
    window.sessionStorage.removeItem(APP_TOKEN_KEY);
  } catch {
    /* storage bloqueado: nada a limpar */
  }
  delete tokens.aluno;
  window.dispatchEvent(new Event(AUTH_EVENT));
}

export async function obterGoogleConfig(): Promise<GoogleConfig> {
  if (!googleConfigPromise) {
    googleConfigPromise = fetch(`${API_BASE}/v1/auth/google/config`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Configuração de login indisponível (${res.status})`);
        return (await res.json()) as GoogleConfig;
      })
      .catch((error: unknown) => {
        googleConfigPromise = null;
        throw error;
      });
  }
  return googleConfigPromise;
}

export function useGoogleLoginConfig(): {
  config: GoogleConfig | null;
  carregando: boolean;
} {
  const [config, setConfig] = useState<GoogleConfig | null>(null);
  const [carregando, setCarregando] = useState(true);
  useEffect(() => {
    let vivo = true;
    obterGoogleConfig()
      .then((data) => vivo && setConfig(data))
      .catch(() => vivo && setConfig(null))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, []);
  return { config, carregando };
}

async function obterToken(perfil: Perfil): Promise<string> {
  const guardado = perfil === "aluno" ? getAppToken() : getPainelToken(perfil);
  if (guardado) return guardado;
  const google = await obterGoogleConfig();
  if (google.enabled) {
    throw new ApiError(
      perfil === "aluno"
        ? "Faça login com Google para acessar o app do aluno."
        : perfil === "gestor"
          ? "Entre com Google para acessar o painel da academia."
          : "Entre com Google para acessar o painel do anunciante.",
      401,
    );
  }
  const res = await fetch(`${API_BASE}/v1/auth/demo?perfil=${perfil}`, { method: "POST" });
  if (!res.ok) throw new ApiError(`Login indisponível (${res.status}).`, res.status);
  const { access_token } = (await res.json()) as { access_token: string };
  tokens[perfil] = access_token;
  return access_token;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

export async function api<T>(perfil: Perfil, path: string, init: RequestInit = {}): Promise<T> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    let res: Response;
    try {
      const token = await obterToken(perfil);
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...init.headers,
        },
      });
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError("Não foi possível conectar à API. Verifique se o servidor está no ar.");
    }
    if (res.status === 401 && tentativa === 0) {
      if (perfil === "aluno") clearAppToken();
      else clearPainelSessao(perfil);
      continue;
    }
    if (!res.ok) {
      let detalhe = "";
      try {
        const corpo = (await res.json()) as { detail?: unknown };
        if (typeof corpo.detail === "string") detalhe = corpo.detail;
      } catch {
        /* corpo não é JSON */
      }
      throw new ApiError(detalhe || `Erro ${res.status} em ${path}`, res.status);
    }
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }
  throw new ApiError("Sessão expirada");
}

export type Estado<T> = {
  data: T | null;
  erro: string | null;
  carregando: boolean;
  recarregar: () => void;
  mutar: (fn: (atual: T) => T) => void;
};

/** Busca dados e refaz a busca quando `chave` muda. */
export function useApi<T>(chave: string, buscar: () => Promise<T>): Estado<T> {
  const [data, setData] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [tick, setTick] = useState(0);
  const fn = useRef(buscar);
  fn.current = buscar;

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro(null);
    fn
      .current()
      .then((d) => vivo && setData(d))
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : "Erro inesperado"))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
  }, [chave, tick]);

  const recarregar = useCallback(() => setTick((t) => t + 1), []);
  const mutar = useCallback((f: (atual: T) => T) => setData((d) => (d === null ? d : f(d))), []);
  return { data, erro, carregando, recarregar, mutar };
}

// ---------------- App do aluno ----------------
export type TipoExercicio = "forca" | "cardio" | "isometria";
export type Exercicio = {
  ordem: number;
  nome: string;
  series: string;
  carga: string | null;
  imagem_url: string | null;
  descanso_segundos: number;
  // vindos da biblioteca e da ficha do professor
  exercicio_id?: string | null;
  tipo?: TipoExercicio;
  imagens?: string[];
  musculos?: string[];
  instrucoes_en?: string[];
  aparelho?: string | null;
  series_total?: number | null;
  repeticoes?: string | null;
  duracao_s?: number | null;
  series_feitas?: number;
  concluido?: boolean;
};
export type Treino = {
  treino_id: string;
  minutos: number;
  foco: string;
  exercicios: Exercicio[];
  descanso_segundos: number;
  ficha_letra?: string | null;
  descanso_aparelhos_s?: number | null;
};
export type Concluido = { proximo_ordem: number | null; treino_concluido: boolean };
export type Anuncio = {
  campanha_id: string;
  marca: string;
  categoria: string | null;
  desconto: string;
  manchete: string;
  corpo: string;
  cupom: string;
  qr_url: string;
};
export type Descanso = { descanso_segundos: number; campanha: Anuncio | null };

export const gerarTreino = (minutos: number, foco: string) =>
  api<Treino>("aluno", "/v1/treinos/gerar", { method: "POST", body: JSON.stringify({ minutos, foco }) });

export const iniciarDescanso = (treinoId: string, ordem: number) =>
  api<Descanso>("aluno", `/v1/treinos/${treinoId}/descanso`, {
    method: "POST",
    body: JSON.stringify({ ordem }),
  });

export const concluirExercicio = (treinoId: string, ordem: number) =>
  api<Concluido>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}/concluir`, { method: "POST" });

// ---------------- Painel da academia ----------------
export type Origem = "mensalidade" | "anuncio" | "jukebox";
export type Receita = Record<Origem, number>;

export type TelaResumo = {
  id: string;
  sala: string;
  status: "online" | "pausada" | "offline";
  resolucao: string;
  ultimo_heartbeat: string | null;
};

export type ResumoAcademia = {
  academia: { nome: string; unidade: string | null };
  mes: string;
  fechamento: string;
  alunos_ativos: number;
  novos_no_mes: number;
  inadimplencia_pct: number;
  receita_centavos: Receita;
  receita_anterior_centavos: Receita;
  telas: TelaResumo[];
  jukebox: { pedidos: number; segundos: number };
  ultimos_checkins: { nome: string; plano: string; situacao: Situacao; entrada_em: string }[];
};

export type Situacao = "em_dia" | "pendente" | "atrasado";

export type Aluno = {
  id: string;
  nome: string;
  email: string;
  plano: string;
  matriculado_em: string;
  mensalidade_centavos: number;
  situacao: Situacao;
  freq_semanal: number;
  ultimo_checkin: string | null;
};

export type ListaAlunos = {
  itens: Aluno[];
  contagem: { todos: number; em_dia: number; pendente: number; atrasado: number; ticket: number };
  frequencia_media: number;
  limit: number;
  offset: number;
};

export type Financeiro = {
  mes: string;
  receita_centavos: Receita;
  recebido_centavos: number;
  a_receber_centavos: number;
  repasse_liquido_centavos: number;
  taxas_centavos: number;
  movimentacoes: {
    data: string;
    descricao: string;
    origem: Origem;
    valor_centavos: number;
    status: "liquidado" | "a_receber" | "recusado";
  }[];
  repasses: {
    data: string;
    anunciante: string;
    bruto_centavos: number;
    taxa_centavos: number;
    liquido_centavos: number;
    status: "pendente" | "em_transito" | "pago" | "falhou";
  }[];
};

export type Tela = TelaResumo & {
  pareada_em: string | null;
  codigo_pareamento: string | null;
  qr_mes: number;
};
export type TelasPayload = {
  telas: Tela[];
  fila: { titulo: string; artista: string; duracao_segundos: number; solicitante: string }[];
};

export const resumoAcademia = (mes: string) => api<ResumoAcademia>("gestor", `/v1/academia/resumo?mes=${mes}`);
export const alunosAcademia = (situacao: Situacao | null, offset: number, limit = 25) =>
  api<ListaAlunos>(
    "gestor",
    `/v1/academia/alunos?limit=${limit}&offset=${offset}${situacao ? `&situacao=${situacao}` : ""}`,
  );
export const financeiroAcademia = (mes: string) => api<Financeiro>("gestor", `/v1/academia/financeiro?mes=${mes}`);
export const telasAcademia = () => api<TelasPayload>("gestor", "/v1/academia/telas");
export const pausarTela = (id: string) =>
  api<{ id: string; status: Tela["status"] }>("gestor", `/v1/academia/telas/${id}/pausar`, { method: "POST" });
export const parearTela = () =>
  api<{ id: string; codigo: string }>("gestor", "/v1/academia/telas/pareamento", { method: "POST" });

// ---------------- Painel do anunciante ----------------
export type Periodo = "7d" | "30d";
export type Totais = { impressoes: number; gasto: number; scans: number; resgates: number };

export type CampanhasPayload = {
  conta: { nome: string; saldo_centavos: number };
  periodo: Periodo;
  academias: number;
  telas: number;
  totais: Totais;
  anterior: Totais;
  serie: { dia: string; scans: number; resgates: number }[];
  campanhas: {
    id: string;
    nome: string;
    academia: string;
    status: "ativa" | "pausada" | "rascunho" | "encerrada";
    janela: string;
    impressoes: number;
    scans: number;
    gasto: number;
  }[];
  gasto_mes_centavos: number;
};

export type MetricasPayload = {
  conta: { nome: string; saldo_centavos: number };
  periodo: Periodo;
  totais: Totais;
  horas: { faixa: string; scans: number }[];
  criativos: { nome: string; scans: number; resgates: number; gasto: number }[];
  academias: {
    nome: string;
    bairro: string;
    telas: number;
    impressoes: number;
    scans: number;
    resgates: number;
    gasto: number;
  }[];
};

export type FaturamentoPayload = {
  conta: { nome: string; saldo_centavos: number };
  investido_mes_centavos: number;
  resgates_mes: number;
  repassado_centavos: number;
  faturas: { data: string; descricao: string; valor_centavos: number; nota_fiscal: string; status: string }[];
};

export const campanhasAnunciante = (periodo: Periodo) =>
  api<CampanhasPayload>("anunciante", `/v1/anunciante/campanhas?periodo=${periodo}`);
export const metricasAnunciante = (periodo: Periodo) =>
  api<MetricasPayload>("anunciante", `/v1/anunciante/metricas?periodo=${periodo}`);
export const faturamentoAnunciante = () => api<FaturamentoPayload>("anunciante", "/v1/anunciante/faturamento");
export const alterarCampanha = (id: string, ativa: boolean) =>
  api<{ id: string; status: string }>("anunciante", `/v1/anunciante/campanhas/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ ativa }),
  });

// ---------------- Jukebox (Spotify) ----------------
export type FaixaSpotify = {
  id: string;
  titulo: string;
  artista: string;
  duracao_segundos: number;
  capa_url: string | null;
  explicita: boolean;
};
export type PlaylistSpotify = {
  id: string;
  name: string;
  owner: string;
  cover_url: string | null;
  tracks_total: number;
};
export type PlaylistBiblioteca = PlaylistSpotify & {
  spotify_id: string;
  adicionada_em: string;
};
export type ItemFila = {
  id: string;
  titulo: string;
  artista: string;
  duracao_segundos: number;
  capa_url: string | null;
  solicitante: string;
};
export type FaixaBiblioteca = {
  spotify_id: string;
  titulo: string;
  artista: string;
  duracao_segundos: number;
  capa_url: string | null;
  adicionada_em: string;
};

export const statusJukebox = () => api<{ spotify_configurado: boolean }>("aluno", "/v1/jukebox/status");
export const buscarMusicas = (q: string) =>
  api<{ faixas: FaixaSpotify[] }>("aluno", `/v1/jukebox/busca?q=${encodeURIComponent(q)}`);
export const buscarPlaylists = (q: string) =>
  api<{ playlists: PlaylistSpotify[] }>("aluno", `/v1/jukebox/playlists?q=${encodeURIComponent(q)}`);
export const faixasPlaylist = (spotifyId: string, limite = 30) =>
  api<{ faixas: FaixaSpotify[] }>(
    "aluno",
    `/v1/jukebox/playlists/${encodeURIComponent(spotifyId)}/faixas?limite=${limite}`,
  );
export const pedirMusica = (spotifyId: string) =>
  api<{ pedido_id: string; titulo: string; artista: string; posicao: number }>("aluno", "/v1/jukebox/pedidos", {
    method: "POST",
    body: JSON.stringify({ spotify_id: spotifyId }),
  });
export const filaJukebox = () => api<{ fila: ItemFila[] }>("aluno", "/v1/jukebox/fila");
export const bibliotecaJukebox = () => api<{ faixas: FaixaBiblioteca[] }>("aluno", "/v1/jukebox/biblioteca");
export const salvarBiblioteca = (spotifyId: string) =>
  api<FaixaBiblioteca>("aluno", "/v1/jukebox/biblioteca", {
    method: "POST",
    body: JSON.stringify({ spotify_id: spotifyId }),
  });
export const removerBiblioteca = (spotifyId: string) =>
  api<void>("aluno", `/v1/jukebox/biblioteca/${encodeURIComponent(spotifyId)}`, { method: "DELETE" });
export const playlistsBiblioteca = () =>
  api<{ playlists: PlaylistBiblioteca[] }>("aluno", "/v1/jukebox/biblioteca/playlists");
export const salvarPlaylistBiblioteca = (spotifyId: string) =>
  api<PlaylistBiblioteca>("aluno", "/v1/jukebox/biblioteca/playlists", {
    method: "POST",
    body: JSON.stringify({ spotify_id: spotifyId }),
  });
export const removerPlaylistBiblioteca = (spotifyId: string) =>
  api<void>("aluno", `/v1/jukebox/biblioteca/playlists/${encodeURIComponent(spotifyId)}`, { method: "DELETE" });

// ---------------- OAuth e reprodução oficial do Spotify ----------------
export type SpotifyConfig = {
  client_id: string;
  authorize_url: string;
  redirect_uri: string;
  scopes: string;
  configured: boolean;
  connect_enabled?: boolean;
};
export type SpotifyToken = {
  access_token: string;
  refresh_token: string | null;
  expires_in: number;
  token_type: string;
};
export type SpotifyPlaybackBody = {
  context_uri?: string;
  uris?: string[];
  position_ms?: number;
};

/** Estas chamadas não usam o JWT do aluno: o token é o do Spotify. */
export async function spotifyConfig(): Promise<SpotifyConfig> {
  const response = await fetch(`${API_BASE}/v1/spotify/config`);
  if (!response.ok) throw new ApiError(`Configuração do Spotify indisponível (${response.status})`, response.status);
  return response.json() as Promise<SpotifyConfig>;
}

export const trocarCodigoSpotify = (code: string, codeVerifier: string, redirectUri: string) =>
  fetchSpotifyToken("/v1/spotify/token", {
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
  });

export const renovarTokenSpotify = (refreshToken: string) =>
  fetchSpotifyToken("/v1/spotify/refresh", { refresh_token: refreshToken });

async function fetchSpotifyToken(path: string, body: object): Promise<SpotifyToken> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Não foi possível conectar ao servidor para autenticar no Spotify.");
  }
  const payload = (await response.json().catch(() => ({}))) as Partial<SpotifyToken> & { detail?: string };
  if (!response.ok || typeof payload.access_token !== "string") {
    throw new ApiError(payload.detail || `Erro ${response.status} no Spotify`, response.status);
  }
  return {
    access_token: payload.access_token,
    refresh_token: typeof payload.refresh_token === "string" ? payload.refresh_token : null,
    expires_in: typeof payload.expires_in === "number" ? payload.expires_in : 3600,
    token_type: typeof payload.token_type === "string" ? payload.token_type : "Bearer",
  };
}

export async function spotifyPlayback(
  accessToken: string,
  body: SpotifyPlaybackBody | null = null,
  method: "PUT" | "POST" = "PUT",
  path = "/v1/me/player/play",
): Promise<Response> {
  return fetch(`https://api.spotify.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

// ---------------- TV (WebSocket) ----------------
export type TvAuth = { token: string; academia_id: string };

export async function parearTv(codigo: string): Promise<TvAuth> {
  const res = await fetch(`${API_BASE}/v1/tv/parear`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ codigo }),
  });
  const corpo = (await res.json().catch(() => ({}))) as { access_token?: string; academia_id?: string; detail?: string };
  if (!res.ok || !corpo.access_token || !corpo.academia_id) throw new ApiError(corpo.detail || "Código inválido");
  return { token: corpo.access_token, academia_id: corpo.academia_id };
}

/** Só existe com ENABLE_DEMO_LOGIN no servidor. */
export async function telaDemo(): Promise<TvAuth> {
  const res = await fetch(`${API_BASE}/v1/auth/demo?perfil=tela`, { method: "POST" });
  const corpo = (await res.json().catch(() => ({}))) as { access_token?: string; academia_id?: string };
  if (!res.ok || !corpo.access_token || !corpo.academia_id) throw new ApiError("Tela demo indisponível neste servidor");
  return { token: corpo.access_token, academia_id: corpo.academia_id };
}

export const tvSocketUrl = (a: TvAuth) =>
  `${API_BASE.replace(/^http/, "ws")}/ws/tv/${a.academia_id}?token=${encodeURIComponent(a.token)}`;


// ---------------- Ajustes do treino ----------------
export type Ajuste = {
  series?: string;
  carga?: string;
  descanso_segundos?: number;
  aplicar_descanso_a_todos?: boolean;
};
export type Alternativa = {
  exercicio_id: string;
  nome: string;
  series: string;
  carga: string | null;
  imagem_url: string | null;
  descanso_segundos: number;
};

export const ajustarExercicio = (treinoId: string, ordem: number, ajuste: Ajuste) =>
  api<Treino>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}`, { method: "PATCH", body: JSON.stringify(ajuste) });
export const alternativasExercicio = (treinoId: string, ordem: number) =>
  api<Alternativa[]>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}/alternativas`);
export const trocarExercicio = (treinoId: string, ordem: number, exercicioId: string) =>
  api<Treino>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}/trocar`, {
    method: "PUT",
    body: JSON.stringify({ exercicio_id: exercicioId }),
  });
export const removerExercicio = (treinoId: string, ordem: number) =>
  api<Treino>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}`, { method: "DELETE" });

// ---------------- Desempenho e evolução ----------------
export type Progresso = {
  meta_semanal: number;
  semana: { treinos: number; meta: number };
  sequencia: { atual: number; melhor: number };
  totais: { treinos: number; minutos: number; exercicios: number; volume_kg: number };
  semanas: { inicio: string; treinos: number; volume_kg: number }[];
  por_foco: { foco: string; treinos: number }[];
  recordes: { exercicio: string; kg: number; data: string; evolucao_kg: number; sessoes: number }[];
  evolucao_carga: { exercicio: string; pontos: { data: string; kg: number }[] }[];
  pontuacao: { total: number; nivel: string; consistencia: number; progressao: number; conclusao: number };
  conquistas: { id: string; titulo: string; descricao: string; conquistada: boolean }[];
  metas: MetaExercicio[];
  opcoes_meta: string[];
};
export type MetaExercicio = {
  exercicio: string;
  alvo_kg: number;
  atual_kg: number;
  pct: number;
  atingida: boolean;
  prazo: string | null;
  dias_restantes: number | null;
  previsao_dias: number | null;
};
export type ResumoTreino = {
  treino_id: string;
  foco: string;
  duracao_min: number;
  exercicios_concluidos: number;
  exercicios_total: number;
  volume_kg: number;
  recordes: { exercicio: string; kg: number; anterior_kg: number }[];
  esforco: number | null;
};

export const meuProgresso = () => api<Progresso>("aluno", "/v1/progresso");
export const definirMeta = (meta: number) =>
  api<{ meta_semanal: number }>("aluno", "/v1/progresso/meta", { method: "PUT", body: JSON.stringify({ meta_semanal: meta }) });
export const resumoTreino = (treinoId: string) => api<ResumoTreino>("aluno", `/v1/treinos/${treinoId}/resumo`);
export const avaliarTreino = (treinoId: string, esforco: number) =>
  api<void>("aluno", `/v1/treinos/${treinoId}/avaliar`, { method: "POST", body: JSON.stringify({ esforco }) });


// ---------------- Metas, preferências e ranking ----------------
export const salvarMetaExercicio = (exercicio: string, alvo_kg: number, prazo: string | null) =>
  api<{ ok: boolean }>("aluno", "/v1/progresso/metas", { method: "PUT", body: JSON.stringify({ exercicio, alvo_kg, prazo }) });
export const removerMetaExercicio = (exercicio: string) =>
  api<void>("aluno", `/v1/progresso/metas?exercicio=${encodeURIComponent(exercicio)}`, { method: "DELETE" });

export type Preferencias = { ranking_visivel: boolean; lembretes_whatsapp: boolean; telefone: string | null };
export const minhasPreferencias = () => api<Preferencias>("aluno", "/v1/aluno/preferencias");
export const salvarPreferencias = (p: Partial<Preferencias>) =>
  api<Preferencias>("aluno", "/v1/aluno/preferencias", { method: "PUT", body: JSON.stringify(p) });

export type Metrica = "treinos" | "volume" | "sequencia";
export type LinhaRanking = { posicao: number; nome: string; valor: number; treinos: number; melhor_sequencia: number; eu: boolean };
export type RankingPayload = {
  participando: boolean;
  metrica: Metrica;
  total: number;
  itens: LinhaRanking[];
  eu: LinhaRanking | null;
};
export const rankingAcademia = (metrica: Metrica, dias: number) =>
  api<RankingPayload>("aluno", `/v1/ranking?metrica=${metrica}&dias=${dias}`);

// ---------------- Lembretes (gestor) ----------------
export type CandidatoLembrete = {
  aluno_id: string;
  nome: string;
  dias_sem_treinar: number;
  sequencia_perdida: number;
  dias_ativos_30d: number;
  telefone: string | null;
  pode_enviar: boolean;
  bloqueio: "sem_consentimento" | "sem_telefone" | "enviado_recentemente" | null;
  mensagem: string;
  wa_link: string | null;
};
export type LembretesPayload = {
  whatsapp_configurado: boolean;
  candidatos: CandidatoLembrete[];
  historico: { id: string; nome: string; status: "enviado" | "simulado" | "falhou"; mensagem: string; erro: string | null; criado_em: string }[];
};
export const lembretesAcademia = () => api<LembretesPayload>("gestor", "/v1/academia/lembretes");
export const enviarLembretes = (alunoIds: string[] | null) =>
  api<{ resultados: { aluno_id: string; nome: string; status: string; erro: string | null }[]; simulado: boolean }>(
    "gestor",
    "/v1/academia/lembretes/enviar",
    { method: "POST", body: JSON.stringify({ aluno_ids: alunoIds }) },
  );

// ---------------- Fichas de treino (professor) ----------------
export type CatalogoExercicio = {
  id: string;
  nome: string;
  nome_en: string | null;
  foco: string;
  tipo: TipoExercicio;
  equipamento: string | null;
  musculos: string[];
  imagens: string[];
  series_padrao: string;
  principal: boolean;
};
export type FichaItemIn = {
  exercicio_id: string;
  nome_exibicao?: string | null;
  aparelho?: string | null;
  series?: number | null;
  repeticoes?: string | null;
  duracao_s?: number | null;
  carga?: string | null;
  observacao?: string | null;
};
export type FichaDivisaoIn = { letra: string; dias: number[]; itens: FichaItemIn[] };
export type FichaIn = {
  professor?: string | null;
  cref?: string | null;
  objetivo?: string | null;
  restricao?: string | null;
  observacao?: string | null;
  descanso_series_s: number;
  descanso_aparelhos_s: number;
  valida_ate?: string | null;
  divisoes: FichaDivisaoIn[];
};
export type FichaItem = FichaItemIn & {
  id: string;
  ordem: number;
  exercicio_nome: string;
  nome: string;
  tipo: TipoExercicio;
  imagens: string[];
  imagem_url: string | null;
  musculos: string[];
  prescricao: string;
};
export type FichaDivisao = {
  id: string;
  letra: string;
  dias: number[];
  itens: FichaItem[];
  ultimo_treino_em: string | null;
};
export type Ficha = Omit<FichaIn, "divisoes"> & {
  id: string;
  aluno_id: string;
  aluno_nome: string | null;
  vencida: boolean;
  atualizada_em: string;
  divisoes: FichaDivisao[];
  hoje_divisao_id: string | null;
  proxima_divisao_id: string | null;
};
export type AlunoBusca = { id: string; nome: string; email: string; tem_ficha: boolean };

export const buscarExercicios = (q: string) =>
  api<CatalogoExercicio[]>("gestor", `/v1/academia/exercicios?q=${encodeURIComponent(q)}&limite=20`);
export const alunosParaFicha = (q: string) =>
  api<AlunoBusca[]>("gestor", `/v1/academia/fichas/alunos?q=${encodeURIComponent(q)}`);
export async function fichaDoAluno(alunoId: string): Promise<Ficha | null> {
  try {
    return await api<Ficha>("gestor", `/v1/academia/alunos/${alunoId}/ficha`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
export const salvarFicha = (alunoId: string, ficha: FichaIn) =>
  api<Ficha>("gestor", `/v1/academia/alunos/${alunoId}/ficha`, { method: "PUT", body: JSON.stringify(ficha) });
export const excluirFicha = (alunoId: string) =>
  api<void>("gestor", `/v1/academia/alunos/${alunoId}/ficha`, { method: "DELETE" });

export const minhaFicha = () => api<Ficha | null>("aluno", "/v1/ficha");
export const iniciarDivisao = (divisaoId: string) =>
  api<Treino>("aluno", `/v1/treinos/ficha/${divisaoId}`, { method: "POST" });
export const registrarSerie = (treinoId: string, ordem: number, carga_kg: number | null, repeticoes: number | null) =>
  api<Treino>("aluno", `/v1/treinos/${treinoId}/exercicio/${ordem}/serie`, {
    method: "POST",
    body: JSON.stringify({ carga_kg, repeticoes }),
  });

export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export type SessaoDemo = {
  access_token: string;
  academia_nome?: string | null;
  anunciante_nome?: string | null;
};
/** Entra no perfil de demonstração (gestor e anunciante só leitura). */
export async function entrarDemo(perfil: "aluno" | "gestor" | "anunciante"): Promise<SessaoDemo> {
  const res = await fetch(`${API_BASE}/v1/auth/demo?perfil=${perfil}`, { method: "POST" });
  if (!res.ok) throw new ApiError("Demonstração indisponível no momento.", res.status);
  return (await res.json()) as SessaoDemo;
}

// ---------------- Treino montado / editado pelo aluno ----------------
export const buscarExerciciosAluno = (q: string) =>
  api<CatalogoExercicio[]>("aluno", `/v1/exercicios?q=${encodeURIComponent(q)}&limite=20`);
export const montarTreino = (exercicioIds: string[]) =>
  api<Treino>("aluno", "/v1/treinos/montar", { method: "POST", body: JSON.stringify({ exercicio_ids: exercicioIds }) });
export const adicionarExercicioTreino = (treinoId: string, exercicioId: string) =>
  api<Treino>("aluno", `/v1/treinos/${treinoId}/exercicios`, {
    method: "POST",
    body: JSON.stringify({ exercicio_id: exercicioId }),
  });

/** Link curto do app do Spotify (spotify.link/…) -> tipo e id. */
export const resolverLinkSpotify = (url: string) =>
  api<{ tipo: "track" | "playlist" | "album"; id: string }>("aluno", `/v1/spotify/resolver?url=${encodeURIComponent(url)}`);

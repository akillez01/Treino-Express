"use client";

import type { ReactNode } from "react";
import PanelShell from "@/app/_components/PanelShell";
import s from "@/app/_components/panel.module.css";
import PainelGate, { SairPainel, usePainelSessao } from "@/app/_components/PainelGate";
import { telasAcademia, useApi } from "@/lib/api";

const ABAS = [
  { href: "/academia", label: "Visão geral", exact: true },
  { href: "/academia/alunos", label: "Alunos" },
  { href: "/academia/fichas", label: "Fichas" },
  { href: "/academia/financeiro", label: "Financeiro" },
  { href: "/academia/telas", label: "Telas" },
  { href: "/academia/lembretes", label: "Lembretes" },
];

function TelasOnline() {
  const { data } = useApi("telas-online", telasAcademia);
  if (!data) return null;
  const pareadas = data.telas.filter((t) => t.pareada_em);
  const online = pareadas.filter((t) => t.status === "online").length;
  return (
    <div className={s.live}>
      <span className={s.dotLive} />
      {online} DE {pareadas.length} TELAS ONLINE
    </div>
  );
}

const sigla = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

function Painel({ children }: { children: ReactNode }) {
  const sessao = usePainelSessao("gestor");
  const nome = sessao?.nome || "Iron Factory";
  return (
    <PanelShell
      logo={sigla(nome)}
      titulo={nome}
      subtitulo="Painel da academia"
      abas={ABAS}
      status={
        <>
          <TelasOnline />
          <SairPainel perfil="gestor" />
        </>
      }
    >
      {children}
    </PanelShell>
  );
}

export default function AcademiaLayout({ children }: { children: ReactNode }) {
  return (
    <PainelGate perfil="gestor">
      <Painel>{children}</Painel>
    </PainelGate>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ATUALIZADO_EM, CONTATO_EMAIL } from "../_legal/contato";
import s from "../_legal/legal.module.css";

export const metadata: Metadata = { title: "Termos de Serviço · Treino Express" };

export default function Termos() {
  return (
    <main className={s.page}>
      <article className={s.wrap}>
        <h1>Termos de Serviço</h1>
        <p className={s.data}>Atualizados em {ATUALIZADO_EM}</p>

        <h2>1. O serviço</h2>
        <p>
          O Treino Express oferece aos alunos das academias parceiras treinos guiados, cronômetro de descanso, registro
          de progresso, ranking, música durante o treino e ofertas de comércios parceiros.
        </p>

        <h2>2. Conta</h2>
        <p>
          O acesso é feito com uma conta Google. Ao entrar pela primeira vez, você é cadastrado como aluno da academia
          e o cadastro fica pendente até a academia confirmar seu plano. Você é responsável pelo uso da sua conta.
        </p>

        <h2>3. Saúde e segurança</h2>
        <p>
          Os treinos e cargas sugeridos são referências gerais. Respeite seus limites, siga a orientação dos
          professores da academia e procure um médico antes de iniciar atividade física se tiver qualquer condição de
          saúde.
        </p>

        <h2>4. Música</h2>
        <p>
          A música é tocada pelo Spotify, sujeita aos termos do próprio Spotify. O player completo exige uma conta
          Spotify Premium.
        </p>

        <h2>5. Ofertas de parceiros</h2>
        <p>
          As ofertas exibidas são de responsabilidade de cada anunciante. O Treino Express não vende produtos dos
          parceiros.
        </p>

        <h2>6. Mudanças e encerramento</h2>
        <p>
          Podemos atualizar o serviço e estes termos; mudanças relevantes serão avisadas no app. Você pode deixar de
          usar o serviço e pedir a exclusão dos seus dados a qualquer momento.
        </p>

        <h2>7. Contato</h2>
        <p>
          <a href={`mailto:${CONTATO_EMAIL}`}>{CONTATO_EMAIL}</a>
        </p>

        <p style={{ marginTop: 32 }}>
          <Link href="/privacidade">Política de Privacidade</Link> · <Link href="/aluno">Voltar ao app</Link>
        </p>
      </article>
    </main>
  );
}

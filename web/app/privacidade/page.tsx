import type { Metadata } from "next";
import Link from "next/link";
import { ATUALIZADO_EM, CONTATO_EMAIL } from "../_legal/contato";
import s from "../_legal/legal.module.css";

export const metadata: Metadata = { title: "Política de Privacidade · Treino Express" };

export default function Privacidade() {
  return (
    <main className={s.page}>
      <article className={s.wrap}>
        <h1>Política de Privacidade</h1>
        <p className={s.data}>Atualizada em {ATUALIZADO_EM}</p>

        <p>
          O Treino Express é o app de treino usado pelos alunos das academias parceiras. Esta política explica quais
          dados tratamos, para quê e quais são os seus direitos, conforme a Lei Geral de Proteção de Dados (Lei
          13.709/2018).
        </p>

        <h2>Dados que coletamos</h2>
        <ul>
          <li>
            <strong>Conta Google:</strong> nome e e-mail, usados só para identificar você ao entrar. Não acessamos sua
            senha, contatos, arquivos nem outros dados da conta Google.
          </li>
          <li>
            <strong>Cadastro na academia:</strong> nome, e-mail, telefone (se informado), plano e situação de pagamento.
          </li>
          <li>
            <strong>Treinos:</strong> exercícios feitos, séries, cargas, tempo de descanso, metas, recordes e avaliação
            de esforço.
          </li>
          <li>
            <strong>Spotify (opcional):</strong> se você conectar sua conta, o acesso ao player fica guardado apenas no
            seu navegador. Nos nossos servidores guardamos só as músicas e playlists que você salvar na biblioteca do
            app.
          </li>
        </ul>

        <h2>Para que usamos</h2>
        <ul>
          <li>Montar e registrar seus treinos e mostrar seu progresso e ranking na academia.</li>
          <li>Permitir que a sua academia gerencie seu cadastro e mensalidade.</li>
          <li>Tocar música durante o treino e mostrar a jukebox na TV da academia.</li>
          <li>Exibir ofertas de comércios parceiros durante o descanso, sem compartilhar seus dados pessoais com eles.</li>
        </ul>

        <h2>Compartilhamento</h2>
        <p>
          Seus dados são vistos pela academia em que você está matriculado. Não vendemos dados. Anunciantes recebem
          apenas números agregados (exibições e leituras de QR Code), nunca nome ou e-mail. Usamos provedores de
          infraestrutura (hospedagem e banco de dados) que processam os dados em nosso nome.
        </p>

        <h2>Guarda e exclusão</h2>
        <p>
          Mantemos os dados enquanto você tiver cadastro ativo na academia. Você pode pedir acesso, correção ou
          exclusão dos seus dados a qualquer momento pelo e-mail abaixo ou diretamente na sua academia.
        </p>

        <h2>Contato</h2>
        <p>
          <a href={`mailto:${CONTATO_EMAIL}`}>{CONTATO_EMAIL}</a>
        </p>

        <p style={{ marginTop: 32 }}>
          <Link href="/termos">Termos de Serviço</Link> · <Link href="/aluno">Voltar ao app</Link>
        </p>
      </article>
    </main>
  );
}

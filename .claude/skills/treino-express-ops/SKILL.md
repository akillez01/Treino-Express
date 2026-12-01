---
name: treino-express-ops
description: "Operação do Treino Express em produção (Render + Neon + Vercel): migrations, scripts de gestor/anunciante/ficha, biblioteca de exercícios, login demo, Google e Spotify. Use ao publicar, cadastrar usuários, mexer em fichas/exercícios ou diagnosticar produção deste projeto."
---
# Treino Express — operação

## Onde roda

- **API** FastAPI no Render, blueprint `render.yaml`, serviço `treino-express-api`
  (srv-dc7f1guk1f9s73djaf60, plano free: dorme após ~15 min, primeira chamada lenta).
  Start: `scripts/render-start.sh` → `alembic upgrade head` + uvicorn. Não usar
  `dockerCommand: sh -c '…'` (o Render falha com "not found").
- **Redis**: Render Key Value `red-dbs4tcgn74is738s2480`, URL interna fixa no `render.yaml`.
- **Banco**: Neon. Runtime usa a role `treino_app` (sujeita a RLS por
  `set_config('app.academia_id', …)`); migrations e scripts usam `neondb_owner` (BYPASSRLS).
- **Web**: Next.js 15 em `web/`, Vercel → treinoexpress.vercel.app.
- Cada `git push` na `main` publica API (Render) e web (Vercel).

## Segredos

- `.env` (local) e `.env.prod` (produção) ficam fora do git. **Nunca imprimir.**
- Para rodar script contra produção, exportar sem mostrar:
  ```bash
  set -a; . ./.env.prod; set +a   # só MIGRATIONS_DATABASE_URL é necessária
  PYTHONPATH=. uv run python scripts/<script>.py …
  ```
- `client_secret_*.json` está no `.gitignore` — não commitar.

## Scripts (conexão administrativa)

| Tarefa | Comando |
|---|---|
| Gestor do painel /academia | `scripts/criar_gestor.py <email> <academia_id> ["Nome"]` |
| Usuário do painel /anunciante | `scripts/criar_usuario_anunciante.py <email> <anunciante_id> ["Nome"]` |
| Ficha SESC de exemplo (A=seg/qua/sex, B=ter/qui/sáb) | `scripts/criar_ficha_exemplo.py <email-do-aluno>` |
| Regerar biblioteca do Free Exercise DB | `python3 -I scripts/gerar_biblioteca_exercicios.py <dir>/free-exercise-db/dist/exercises.json` (Python do sistema, tem Pillow) |
| Catálogo base / dados demo | `scripts/seed_catalogo_exercicios.py`, `scripts/seed_demo.py` |

IDs úteis: Iron Factory (academia demo e padrão do Google) `1111…`; anunciante Nutri Prime `5555…`;
aluna demo Marina `2222…`.

## Migrations

- Alembic em `alembic/versions`; produção em **0015**. Migration nova roda sozinha no deploy.
- 0011 gestores · 0012 usuarios_anunciante · 0013 fichas · 0014 biblioteca (~870 exercícios,
  `app/data/biblioteca_exercicios.json`, apelidos em `APELIDOS`) · 0015 fotos locais.
- Tabela nova com dado de academia precisa de RLS igual às existentes; consulta por e-mail
  antes do login usa função `SECURITY DEFINER` (`gestor_por_email`, `anunciante_por_email`).

## Exercícios e fotos

- 40 principais: `web/public/exercicios/demo/<slug>-{0,1}.webp` + guia PT em `web/lib/exercicioGuia.ts`.
  Exercício novo do catálogo principal precisa de entrada nesse arquivo.
- Biblioteca: `web/public/exercicios/bib/<fonte_id>-{0,1}.webp` (domínio público).
- Busca (`ficha_service.buscar_exercicios`): termos normalizados com radical, coluna `busca`
  + apelidos de academia ("leg 45", "puxada", "supino reto").

## Login

- Google Identity Services, client do projeto GCP `treino-express`. Aluno novo pelo Google
  entra como `pendente` (GOOGLE_SELF_SIGNUP) na academia padrão.
- Demo (`ENABLE_DEMO_LOGIN=true`): botão "Ver demonstração" nos painéis; token com `demo=True`
  bloqueia escrita (403) para gestor e anunciante.
- Ao mexer na tela de consentimento: páginas `/privacidade` e `/termos`, contato em
  `web/app/_legal/contato.ts`.

## Spotify

- Web API em Development Mode = 5 contas; cota estendida só para empresas grandes — não pedir.
- Para todos: player flutuante com o embed oficial (`PlayerFlutuante.tsx`), colar link próprio
  (inclui `spotify.link`, resolvido em `GET /v1/spotify/resolver`) e "Abrir no app".
- `SPOTIFY_CONNECT_ENABLED` (padrão false) liga o player completo via SDK.

## Verificar

- Testes: `uv run pytest` (4 erros em `tests/test_tv_ws.py` são antigos: caminho fixo).
- Web: `cd web && npm run build`; conferir no navegador em tamanho de celular.
- Produção: `curl https://treino-express-api.onrender.com/health` (pode demorar se dormindo).

# Mestre IA RPG

Fundação web mobile-first para o Mestre IA RPG. Esta etapa inclui apresentação, cadastro/login/recuperação de senha, perfil protegido, API REST e configuração PWA. O motor de RPG e a inteligência artificial ainda não fazem parte do projeto.

## Requisitos

- Node.js 20 ou superior e npm.
- Projeto Supabase configurado.

## Configuração local

1. Na raiz, instale as dependências: `npm install`.
2. Use a Supabase CLI para revisar e aplicar as migrations versionadas em `supabase/migrations`; os comandos e a conferência do histórico estão em [supabase/README.md](supabase/README.md).
3. Configure `frontend/.env.local` com `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` e `VITE_API_URL`.
4. Configure `backend/.env` com `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `PORT` e `CORS_ORIGIN`.
   O `.env.example` da raiz lista os valores esperados; copie somente as variáveis apropriadas para cada arquivo.
5. Inicie em terminais separados: `npm run dev:backend` e `npm run dev:frontend`.
6. Abra o endereço exibido pelo Vite (normalmente `http://localhost:5173`).

Use somente a chave `sb_publishable_` no frontend e no backend. Nunca use `sb_secret_` ou a antiga chave `service_role` no navegador nem a envie ao repositório. O acesso aos perfis é limitado por RLS, independente do backend.

## Verificação

- `npm test` executa os testes da API.
- `npm run build` compila o backend e gera a versão web do frontend.
- `GET http://localhost:3001/api/v1/health` verifica a API.
- `GET http://localhost:3001/api/v1/me` requer `Authorization: Bearer <access_token>` de uma sessão Supabase válida.

## Iniciar a versão compilada

Depois de executar `npm run build`, use `npm run start:frontend` para visualizar o frontend compilado e `npm run start:backend` para iniciar a API. Para desenvolvimento com recarga automática, use `npm run dev:frontend` e `npm run dev:backend`.

## Publicação

- **Frontend:** publique `frontend/dist` em um host estático. Para instalação PWA, sirva em HTTPS; o Vite gera o service worker e o manifesto no build.
- **Backend:** publique o workspace `backend` no Render com diretório raiz do repositório, comando de build `npm install && npm run build --workspace=backend` e comando de início `npm run start --workspace=backend`. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORS_ORIGIN` (origem do frontend) e `PORT` (fornecida pelo Render).
- **Supabase:** habilite confirmação de e-mail conforme a política do projeto e configure as URLs de redirecionamento para incluir a URL local e a URL publicada.

Consulte [docs/architecture.md](docs/architecture.md) para os limites dos módulos e decisões de segurança.

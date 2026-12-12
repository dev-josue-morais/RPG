# Arquitetura e configuração

## Módulos

- `frontend/src/auth`: sessão e autenticação Supabase.
- `frontend/src/pages`: telas e rotas; `components` contém navegação e controle de acesso.
- `backend/src/routes`: endpoints versionados; `middleware` protege rotas e centraliza erros.
- `supabase/migrations`: esquema PostgreSQL e políticas de acesso gerenciados pela Supabase CLI. Não há dados fictícios nesta etapa.

O frontend acessa Supabase Auth e a tabela `profiles` com a chave `sb_publishable_`; a API valida tokens usando `auth.getUser(token)` e nunca confia apenas em decodificação local. O endpoint `/me` retorna somente a identidade validada. Chaves `sb_secret_` não são necessárias nem aceitas pela configuração da aplicação.

## Supabase

1. Crie um projeto Supabase e copie a URL e a chave `sb_publishable_`.
2. Aplique as migrations versionadas em `supabase/migrations` usando os comandos descritos em `supabase/README.md`.
3. Em **Authentication → URL Configuration**, defina o endereço local (`http://localhost:5173`) e os endereços de produção permitidos.
4. Configure `frontend/.env.local` e `backend/.env`, conforme `.env.example`.

A tabela `profiles` usa o UUID de `auth.users` como chave e tem RLS habilitado. Cada política verifica `auth.uid() = id`; um trigger cria o perfil no cadastro. As regras continuam valendo para acesso direto via API Supabase.

## API

- `GET /api/v1/health`: estado da API, sem autenticação.
- `GET /api/v1/me`: identidade do usuário autenticado.

Configure `CORS_ORIGIN` com a origem exata do frontend. O middleware registra método, caminho, status e duração; erros não expõem stack traces na resposta de produção.

## PWA

Manifesto e service worker são gerados pelo `vite-plugin-pwa`. O ícone SVG em `frontend/public/icon.svg` pode ser substituído e referenciado no manifesto em `frontend/vite.config.ts`. A instalação requer HTTPS fora de `localhost`. Cache offline de dados de usuário/campanhas não está habilitado.

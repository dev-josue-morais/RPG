# Arquitetura e configuração

## Módulos

- `frontend/src/auth`: sessão e autenticação Supabase.
- `frontend/src/pages`: telas e rotas; `components` contém navegação e controle de acesso.
- `backend/src/routes`: endpoints versionados; `services` contém operações de domínio; `middleware` valida tokens e centraliza erros.
- `supabase/migrations`: esquema PostgreSQL e políticas de acesso gerenciados pela Supabase CLI.

O frontend acessa Supabase Auth com a chave `sb_publishable_` e usa a API REST para mundos, campanhas e personagens. A API valida tokens com `auth.getUser(token)` e encaminha o bearer validado ao Supabase Data API; as operações são executadas sob a identidade do usuário e respeitam RLS. Chaves `sb_secret_` não são usadas.

## Supabase

1. Crie um projeto Supabase e copie a URL e a chave `sb_publishable_`.
2. Aplique as migrations versionadas em `supabase/migrations` usando os comandos descritos em `supabase/README.md`.
3. Em **Authentication → URL Configuration**, defina o endereço local (`http://localhost:5173`) e os endereços de produção permitidos.
4. Configure `frontend/.env.local` e `backend/.env`, conforme `.env.example`.

A tabela `profiles` usa o UUID de `auth.users` como chave e tem RLS habilitado. `worlds` limita a leitura e edição ao proprietário. `campaigns` permite leitura aos membros e escrita ao proprietário; o proprietário é incluído automaticamente em `campaign_members`. O backend deriva `owner_id` do token validado, e o banco também impede a alteração do proprietário.

Campanhas referenciam o mundo, o sistema de RPG e a versão exata do ruleset por chaves estrangeiras. Um trigger exige sistema e ruleset publicados na criação ou troca de versão, grava `started_at` ao iniciar e bloqueia a alteração do ruleset depois disso. A exclusão do mundo é impedida enquanto existirem campanhas.

`character_templates` guarda modelos privados ao proprietário. `campaign_characters` guarda cópias independentes desses modelos ou fichas criadas diretamente na campanha; alterações ao modelo não propagam para instâncias. Participantes podem ler personagens da campanha, enquanto edição e exclusão exigem que o usuário seja o proprietário da ficha e ainda seja membro. O acesso aos modelos é restrito ao proprietário. A migration de personagens depende de `campaigns` e `campaign_members` e deve ser aplicada depois da migration de mundos e campanhas.

## API

- `GET /api/v1/health`: estado da API, sem autenticação.
- `GET /api/v1/me`: identidade do usuário autenticado.
- `/api/v1/worlds` e `/api/v1/campaigns`: CRUD autenticado com paginação nas listagens.
- `/api/v1/characters`: CRUD autenticado de modelos independentes, com paginação.
- `/api/v1/campaigns/:campaignId/characters`: listagem e CRUD de instâncias de personagens da campanha.
- `GET /api/v1/game-systems` e `GET /api/v1/game-systems/:id/rulesets`: catálogo publicado para os formulários de campanha.

Configure `CORS_ORIGIN` com a origem exata do frontend. O middleware registra método, caminho, status e duração; erros não expõem stack traces na resposta de produção.

## PWA

Manifesto e service worker são gerados pelo `vite-plugin-pwa`. O ícone SVG em `frontend/public/icon.svg` pode ser substituído e referenciado no manifesto em `frontend/vite.config.ts`. A instalação requer HTTPS fora de `localhost`. Cache offline de dados de usuário/campanhas não está habilitado.

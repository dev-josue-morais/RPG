# Arquitetura e configuração

## Módulos

- `frontend/src/auth`: sessão e autenticação Supabase.
- `frontend/src/pages`: telas e rotas; `components` contém navegação e controle de acesso.
- `backend/src/routes`: endpoints versionados; `services` contém operações de domínio; `middleware` valida tokens e centraliza erros.
- `backend/src/engine`: rolagens sem `eval`, contratos de adaptadores e execução de testes com atributos lidos da ficha da campanha.
- `supabase/migrations`: esquema PostgreSQL e políticas de acesso gerenciados pela Supabase CLI.

O frontend acessa Supabase Auth com a chave `sb_publishable_` e usa a API REST para mundos, campanhas, personagens e o motor de jogo. A API valida tokens com `auth.getUser(token)` e encaminha o bearer validado ao Supabase Data API; leituras e validações respeitam RLS. Para registrar resultados imutáveis, somente o backend usa `SUPABASE_SECRET_KEY`; essa chave nunca deve ser configurada no frontend.

## Supabase

1. Crie um projeto Supabase e copie a URL, a chave `sb_publishable_` e uma chave `sb_secret_` para uso exclusivo do backend.
2. Aplique as migrations versionadas em `supabase/migrations` usando os comandos descritos em `supabase/README.md`.
3. Em **Authentication → URL Configuration**, defina o endereço local (`http://localhost:5173`) e os endereços de produção permitidos.
4. Configure `frontend/.env.local` e `backend/.env`, conforme `.env.example`.

A tabela `profiles` usa o UUID de `auth.users` como chave e tem RLS habilitado. `worlds` limita a leitura e edição ao proprietário. `campaigns` permite leitura aos membros e escrita ao proprietário; o proprietário é incluído automaticamente em `campaign_members`. O backend deriva `owner_id` do token validado, e o banco também impede a alteração do proprietário.

Campanhas referenciam o mundo, o sistema de RPG e a versão exata do ruleset por chaves estrangeiras. Um trigger exige sistema e ruleset publicados na criação ou troca de versão, grava `started_at` ao iniciar e bloqueia a alteração do ruleset depois disso. A exclusão do mundo é impedida enquanto existirem campanhas.

`character_templates` guarda modelos privados ao proprietário. `campaign_characters` guarda cópias independentes desses modelos ou fichas criadas diretamente na campanha; alterações ao modelo não propagam para instâncias. Participantes podem ler personagens da campanha, enquanto edição e exclusão exigem que o usuário seja o proprietário da ficha e ainda seja membro. O acesso aos modelos é restrito ao proprietário. A migration de personagens depende de `campaigns` e `campaign_members` e deve ser aplicada depois da migration de mundos e campanhas.

`game_rolls` guarda resultados gerados pelo backend. Participantes podem consultar o histórico, mas somente o papel `service_role` usado no backend recebe permissão de inserção; não há permissões para alterar ou excluir resultados. O núcleo aceita adaptadores específicos por sistema e versão; nenhum sistema publicado está conectado a um adaptador oficial nesta etapa. O adaptador de demonstração é explicitamente experimental e não é registrado pela API de produção.

O Sistema Próprio — RPG armazena snapshots de regras por campanha em `campaign_rule_versions`. A primeira versão copia as regras padrão publicadas; edições do proprietário criam novas versões, e triggers impedem atualizar ou remover snapshots antigos. A criação de personagem e os testes usam a versão vinculada à ficha. O backend valida escolhas, limites, requisitos, incompatibilidades e orçamento com os custos armazenados, sem confiar em custos ou saldo enviados pelo frontend.

O catálogo de inventário é autorizado por campanha e vinculado ao ruleset base. Itens e eventos de histórico são mantidos separadamente. Aquisições e movimentações usam funções PostgreSQL transacionais, acessíveis apenas pelo `service_role`, que bloqueiam a ficha durante a operação e gravam item e evento na mesma transação; chaves de idempotência são únicas por personagem.

O Mestre IA recebe dados da campanha, snapshot de regras da ficha, perfil mecânico do personagem e inventário atual. O provedor apenas gera mensagens; alterações mecânicas continuam sob validação das rotas próprias de personagem e inventário.

## API

- `GET /api/v1/health`: estado da API, sem autenticação.
- `GET /api/v1/me`: identidade do usuário autenticado.
- `/api/v1/worlds` e `/api/v1/campaigns`: CRUD autenticado com paginação nas listagens.
- `/api/v1/characters`: CRUD autenticado de modelos independentes, com paginação.
- `/api/v1/campaigns/:campaignId/characters`: listagem e CRUD de instâncias de personagens da campanha.
- `POST /api/v1/campaigns/:campaignId/rolls`, `POST /api/v1/campaigns/:campaignId/checks` e `GET /api/v1/campaigns/:campaignId/rolls`: rolagens autenticadas, testes conforme adaptador disponível e histórico paginado.
- `GET /api/v1/game-systems` e `GET /api/v1/game-systems/:id/rulesets`: catálogo publicado para os formulários de campanha.
- `GET` e `PUT /api/v1/campaigns/:campaignId/rules`, além de `POST /api/v1/campaigns/:campaignId/characters/from-rules`: regras versionadas e criação de fichas pelo Sistema Próprio — RPG.
- `/api/v1/campaigns/:campaignId/inventory` e `/api/v1/campaigns/:campaignId/characters/:characterId/inventory`: catálogo, inventário e histórico; operações mutáveis são transacionais no banco.
- `/api/v1/campaigns/:campaignId/ai/messages`: mensagens e histórico do Mestre IA, com contexto carregado pelo backend.

Configure `CORS_ORIGIN` com a origem exata do frontend. O middleware registra método, caminho, status e duração; erros não expõem stack traces na resposta de produção.

## PWA

Manifesto e service worker são gerados pelo `vite-plugin-pwa`. O ícone SVG em `frontend/public/icon.svg` pode ser substituído e referenciado no manifesto em `frontend/vite.config.ts`. A instalação requer HTTPS fora de `localhost`. Cache offline de dados de usuário/campanhas não está habilitado.

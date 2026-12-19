# Mestre IA RPG

Aplicação web mobile-first para o Mestre IA RPG. Inclui autenticação, perfil protegido, mundos, campanhas, personagens, regras próprias versionadas, inventário, motor de testes, integração com Mestre IA, API REST e configuração PWA.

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

Use somente a chave `sb_publishable_` no frontend e no backend. Nunca use `sb_secret_` ou a antiga chave `service_role` no navegador nem a envie ao repositório. A API valida cada token com Supabase Auth e encaminha o token validado nas consultas ao banco, para que as políticas RLS autorizem os dados do usuário.

## Mundos e campanhas

Em **Meus Mundos**, crie universos independentes com descrição, história, ambientação e gênero. Cada mundo pode conter várias campanhas. Uma campanha referencia um sistema e uma versão publicada do ruleset, registra seu cenário inicial e configurações e pode ser iniciada, pausada ou concluída.

Os sistemas D&D 5e e Tormenta20 constam no catálogo, mas a criação de campanhas só fica disponível quando houver uma versão jogável publicada para o sistema escolhido. O projeto não cria regras ou versões fictícias.

## Personagens

Em **Meus Personagens**, crie modelos independentes com informações genéricas e editáveis. Ao usar um modelo em uma campanha, o sistema cria uma instância própria da ficha; alterações posteriores no modelo não modificam essa instância. Campos como atributos, nível, vida, defesa e experiência não recebem cálculos automáticos nem regras específicas de sistema.

As fichas independentes são privadas ao proprietário. Personagens de campanha são visíveis aos participantes autorizados e só podem ser editados ou removidos pelo seu proprietário. Campanhas no Sistema Próprio — RPG recebem regras padrão versionadas; o proprietário pode publicar novas versões sem alterar fichas antigas. O backend valida os custos e limites do orçamento. O catálogo de inventário é autorizado pelo proprietário da campanha e cada movimentação registra seu histórico.

## NPCs e criaturas

NPCs e criaturas usam templates versionados e instâncias próprias da campanha, sem depender do orçamento ou da ficha de personagem dos jogadores. Instâncias preservam a versão de origem, localização na exploração, situação, memórias, relações e histórico. Dados mecânicos e segredos ficam em tabelas separadas, com leitura restrita ao mestre; a IA só recebe segredos quando o mestre autoriza o uso na cena atual. Propostas da IA são validadas e permanecem pendentes até aprovação do mestre. NPCs ativos podem ser adicionados a encontros em preparação, sem habilitar ataques ou cálculos de combate.

As migrations `20261218225710_create_campaign_combat.sql`, `20261218231500_create_campaign_npcs.sql` e `20261218231600_allow_npc_combat_participants.sql` são alterações locais ainda não aplicadas. Revise e autorize sua aplicação antes de usar combate ou NPCs em outro ambiente.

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

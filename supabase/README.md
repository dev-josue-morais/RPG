# Banco de dados

O esquema PostgreSQL é mantido em migrations versionadas em `supabase/migrations`. A ordem atual cria `profiles`; os sistemas, rulesets e entradas de compêndio; mundos, campanhas e membros; e personagens. A migration de perfis também cria perfis para usuários Auth existentes, sem substituir registros já existentes.

A migration de mundos e campanhas referencia sistemas e versões de ruleset publicados, cria o proprietário como membro inicial e impede a exclusão de mundos com campanhas. Não inclui regras, versões ou conteúdo fictício.

A migration de personagens depende de `campaigns` e `campaign_members`. Ela separa modelos privados (`character_templates`) das fichas usadas na campanha (`campaign_characters`), que são snapshots independentes. RLS limita os modelos ao proprietário e as fichas da campanha aos participantes; somente o proprietário de cada ficha pode editá-la ou removê-la.

Mensagens dos jogadores usam o cliente autenticado e só podem ser inseridas em nome do próprio jogador. Respostas do Mestre IA são gravadas pelo backend com o cliente `service_role` e marcadas como confiáveis. Membros autorizados continuam lendo o histórico; respostas antigas aparecem como não verificadas e não são enviadas ao contexto do modelo. Mensagens antigas recebem `is_trusted = false` por padrão. Operações de localização do inventário movimentam a pilha completa e registram a quantidade lida da linha bloqueada na mesma transação; consumo e descarte registram a quantidade explicitamente validada.

A migration do motor cria `game_rolls` com integridade referencial e leitura restrita aos participantes da campanha. O papel `authenticated` não pode inserir, editar ou excluir resultados; somente o backend, usando `SUPABASE_SECRET_KEY`, pode inserir registros. O backend valida a associação do usuário e da ficha antes de gravar. Mantenha essa chave exclusivamente no servidor.

## Revisão e aplicação

Valide a configuração e revise os arquivos SQL antes de conectar:

```powershell
npx supabase config validate
npx supabase test db
```

Os testes de banco em `supabase/tests` cobrem RLS, autoria confiável das mensagens e atomicidade/idempotência do inventário. `supabase test db` exige o ambiente Supabase local com Docker; não aplica migrations em projeto remoto.

Para aplicar em um projeto remoto, autentique e vincule o projeto, confira o histórico e faça uma simulação antes do push:

```powershell
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase migration list --remote
npx supabase db push --dry-run
npx supabase db push
```

Não execute `db push` enquanto o histórico remoto não tiver sido comparado com as migrations locais. Se alguma migration já tiver sido aplicada manualmente, reconcilie o histórico explicitamente; não use `--include-all` automaticamente. A migration de perfis pode ser executada em um banco Supabase vazio e seu backfill usa `ON CONFLICT DO NOTHING`.

## Acesso administrativo

As tabelas `game_systems`, `ruleset_versions` e `compendium_entries` permitem leitura pública apenas dos conteúdos publicados. Escritas via `authenticated` são restringidas por RLS à claim confiável `app_metadata.role = 'rpg_admin'`; não use `user_metadata` para autorizar administradores. O backend deve provisionar a claim por um fluxo confiável, fora do cliente.

As migrations revogam explicitamente os privilégios diretos do `service_role` nessas três tabelas; não adicionam grants para essa role. Prefira operações administrativas com um usuário autenticado que tenha a claim administrativa. Se uma automação futura precisar operar com `service_role`, conceda apenas os privilégios de tabela necessários em uma migration revisada e faça a autorização no backend: essa role ignora RLS. Como os triggers de imutabilidade são `SECURITY INVOKER` e bloqueiam linhas de ruleset com `SELECT ... FOR UPDATE`, uma role que execute essas mutações também precisa dos privilégios de leitura e atualização necessários em `ruleset_versions`. A chave `service_role`/`sb_secret_` deve permanecer exclusivamente no servidor e não deve ser adicionada ao frontend.

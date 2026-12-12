# Banco de dados

As alterações do esquema devem ser adicionadas como migrations SQL numeradas e versionadas em `migrations/`. A migration inicial cria `public.profiles`, o trigger de criação automática e políticas RLS por usuário. Não existem seeds de demonstração nesta etapa.

Execute a migration pelo SQL Editor do Supabase ou pela CLI Supabase. Faça backup e revise migrations antes de aplicá-las em produção.

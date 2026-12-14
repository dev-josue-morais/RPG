create policy "Campaign owners can read their campaigns"
  on public.campaigns for select
  to authenticated
  using (owner_id = (select auth.uid()));

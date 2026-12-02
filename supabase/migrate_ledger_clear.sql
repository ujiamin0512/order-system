-- Lets an admin clear the points ledger. Safe to run more than once.
drop policy if exists "ledger: admin delete" on public.order_points_ledger;
create policy "ledger: admin delete" on public.order_points_ledger
  for delete using (public.is_admin());

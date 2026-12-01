-- ============================================================
-- Event operations upgrade
--   * team numbers, so the scoring system's CSV can address groups
--   * points ledger, so every balance change is explainable
--   * readable order codes for the collection desk
--   * market open/closed switch
--   * balance enforcement + duplicate-submit guard in place_order()
--   * partial refunds
--   * live rental tracking
-- Safe to run more than once.
-- ============================================================

-- ---------- Team numbers ----------
alter table public.order_groups add column if not exists team_number integer;
create unique index if not exists order_groups_team_number_key
  on public.order_groups(team_number) where team_number is not null;

-- ---------- Event settings (single row) ----------
create table if not exists public.order_settings (
  id boolean primary key default true check (id),
  market_open boolean not null default true,
  event_name text not null default 'Craft Market',
  closed_message text not null default 'The market is closed.',
  updated_at timestamptz not null default now()
);
insert into public.order_settings (id) values (true) on conflict (id) do nothing;

-- ---------- Readable order codes ----------
create sequence if not exists public.order_code_seq start 1;
alter table public.order_orders add column if not exists code integer;

-- Backfill in creation order, then make it automatic.
do $backfill$
begin
  if exists (select 1 from public.order_orders where code is null) then
    with ordered as (
      select id, row_number() over (order by created_at, id) as rn
      from public.order_orders where code is null
    )
    update public.order_orders o set code = ordered.rn from ordered where o.id = ordered.id;
    perform setval('public.order_code_seq', coalesce((select max(code) from public.order_orders), 0) + 1, false);
  end if;
end
$backfill$;

alter table public.order_orders alter column code set default nextval('public.order_code_seq');
create unique index if not exists order_orders_code_key on public.order_orders(code);

-- ---------- Points ledger ----------
create table if not exists public.order_points_ledger (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.order_groups(id) on delete set null,
  group_name text not null,
  source text not null default 'manual',
  note text,
  old_balance numeric(12,2),
  new_balance numeric(12,2),
  created_at timestamptz not null default now()
);
create index if not exists order_points_ledger_created_idx on public.order_points_ledger(created_at desc);

-- Any change to a balance is recorded, whoever made it.
create or replace function public.order_log_balance()
returns trigger language plpgsql security definer set search_path = public as $fn$
begin
  if tg_op = 'INSERT' then
    if new.points_balance <> 0 then
      insert into public.order_points_ledger (group_id, group_name, source, note, old_balance, new_balance)
      values (new.id, new.name,
              coalesce(nullif(current_setting('app.ledger_source', true), ''), 'manual'),
              nullif(current_setting('app.ledger_note', true), ''), null, new.points_balance);
    end if;
  elsif new.points_balance is distinct from old.points_balance then
    insert into public.order_points_ledger (group_id, group_name, source, note, old_balance, new_balance)
    values (new.id, new.name,
            coalesce(nullif(current_setting('app.ledger_source', true), ''), 'manual'),
            nullif(current_setting('app.ledger_note', true), ''), old.points_balance, new.points_balance);
  end if;
  return new;
end
$fn$;

drop trigger if exists order_groups_log_balance on public.order_groups;
create trigger order_groups_log_balance after insert or update on public.order_groups
  for each row execute function public.order_log_balance();

-- ---------- Import points from the scoring system ----------
-- p_rows: [{"number": 1, "name": "Hang Tuah", "points": 340}, ...]
-- Replaces each group's balance. Unknown team numbers create the group.
create or replace function public.import_points(p_rows jsonb, p_label text default null)
returns jsonb language plpgsql security definer set search_path = public as $fn$
declare
  v_row record;
  v_group public.order_groups%rowtype;
  v_found boolean;
  v_created int := 0;
  v_updated int := 0;
  v_renamed int := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Nothing to import';
  end if;

  perform set_config('app.ledger_source', 'import', true);
  perform set_config('app.ledger_note', coalesce(p_label, 'Scoring import'), true);

  for v_row in
    select (e->>'number')::int as number,
           nullif(trim(e->>'name'), '') as name,
           round((e->>'points')::numeric, 2) as points
    from jsonb_array_elements(p_rows) e
  loop
    if v_row.number is null or v_row.points is null then
      raise exception 'Every row needs a team number and points';
    end if;
    if v_row.points < 0 then
      raise exception 'Team % has negative points', v_row.number;
    end if;

    select * into v_group from public.order_groups where team_number = v_row.number;
    v_found := found;

    if not v_found and v_row.name is not null then
      -- A group created by name before team numbers existed is adopted, not duplicated.
      select * into v_group from public.order_groups
      where team_number is null and lower(name) = lower(v_row.name);
      v_found := found;
    end if;

    if v_found then
      update public.order_groups
      set points_balance = v_row.points,
          team_number = v_row.number,
          name = coalesce(v_row.name, name)
      where id = v_group.id;
      v_updated := v_updated + 1;
      if v_row.name is not null and v_row.name <> v_group.name then
        v_renamed := v_renamed + 1;
      end if;
    else
      insert into public.order_groups (name, team_number, points_balance)
      values (coalesce(v_row.name, 'Team ' || v_row.number), v_row.number, v_row.points);
      v_created := v_created + 1;
    end if;
  end loop;

  return jsonb_build_object('created', v_created, 'updated', v_updated, 'renamed', v_renamed);
end
$fn$;

-- ---------- Rentals currently out ----------
create or replace view public.order_rentals_out with (security_invoker = true) as
  select o.id as order_id, o.code as order_code, o.created_at, o.status,
         g.id as group_id, g.name as group_name, g.team_number,
         p.id as product_id, p.name as product_name, p.rental_minutes,
         oi.quantity
  from public.order_order_items oi
  join public.order_orders o on o.id = oi.order_id
  join public.order_products p on p.id = oi.product_id
  join public.order_groups g on g.id = o.group_id
  where p.is_rental and o.status <> 'completed';

-- ---------- Partial refund ----------
-- Lowers a line's quantity (0 removes it) and recomputes the order total,
-- which returns both the points and the stock.
create or replace function public.refund_item(p_item_id uuid, p_new_quantity integer)
returns void language plpgsql security definer set search_path = public as $fn$
declare
  v_order_id uuid;
  v_current integer;
begin
  -- orders_status_only() refuses any change to total_points from a caller that
  -- is not an admin, and sellers have no login. This flag lets the trigger see
  -- that the change is coming from inside this function, which has already
  -- checked what it is doing. It lasts for this transaction only.
  perform set_config('app.recalculating_order', '1', true);

  if p_new_quantity is null or p_new_quantity < 0 then
    raise exception 'Quantity cannot be negative';
  end if;

  select order_id, quantity into v_order_id, v_current
  from public.order_order_items where id = p_item_id;
  if not found then
    raise exception 'Unknown order line';
  end if;
  if p_new_quantity > v_current then
    raise exception 'A refund can only lower the quantity';
  end if;

  if p_new_quantity = 0 then
    delete from public.order_order_items where id = p_item_id;
  else
    update public.order_order_items set quantity = p_new_quantity where id = p_item_id;
  end if;

  update public.order_orders o
  set total_points = coalesce((
    select sum(oi.quantity * oi.point_price) from public.order_order_items oi where oi.order_id = o.id
  ), 0)
  where o.id = v_order_id;

  -- An order with nothing left in it is not an order.
  delete from public.order_orders o
  where o.id = v_order_id
    and not exists (select 1 from public.order_order_items oi where oi.order_id = o.id);
end
$fn$;

-- ---------- Checkout: balance, market switch, duplicate guard ----------
create or replace function public.place_order(p_group_id uuid, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $fn$
declare
  v_order_id uuid;
  v_total numeric(12,2) := 0;
  v_item record;
  v_product public.order_products%rowtype;
  v_avail record;
  v_norm jsonb;
  v_sig jsonb;
  v_candidate uuid;
  v_balance numeric(12,2);
  v_spent numeric(12,2);
  v_open boolean;
  v_closed text;
begin
  select market_open, closed_message into v_open, v_closed from public.order_settings where id;
  if not coalesce(v_open, true) then
    raise exception '%', coalesce(v_closed, 'The market is closed.');
  end if;

  if not exists (select 1 from public.order_groups where id = p_group_id) then
    raise exception 'Unknown group';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Cart is empty';
  end if;

  -- Merge repeated lines for the same product, so one cart is one line per product.
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'quantity', quantity) order by product_id)
  into v_norm
  from (
    select (e->>'product_id')::uuid as product_id, sum((e->>'quantity')::int) as quantity
    from jsonb_array_elements(p_items) e
    group by 1
  ) s;

  -- Serialise checkouts so two groups cannot both grab the last unit.
  perform pg_advisory_xact_lock(hashtext('place_order'));

  -- A double tap on a flaky connection returns the order already placed.
  for v_candidate in
    select o.id from public.order_orders o
    where o.group_id = p_group_id and o.created_at > now() - interval '30 seconds'
  loop
    select jsonb_agg(jsonb_build_object('product_id', oi.product_id, 'quantity', oi.quantity) order by oi.product_id)
    into v_sig from public.order_order_items oi where oi.order_id = v_candidate;
    if v_sig = v_norm then
      return v_candidate;
    end if;
  end loop;

  for v_item in
    select (e->>'product_id')::uuid as product_id, (e->>'quantity')::int as quantity
    from jsonb_array_elements(v_norm) e
  loop
    if v_item.quantity is null or v_item.quantity <= 0 then
      raise exception 'Invalid quantity';
    end if;
    select * into v_product from public.order_products where id = v_item.product_id;
    if not found then
      raise exception 'Unknown product';
    end if;
    select * into v_avail from public.get_availability(p_group_id) a where a.product_id = v_item.product_id;
    if v_avail.global_remaining is not null and v_item.quantity > v_avail.global_remaining then
      raise exception 'Only % of "%" left in stock', greatest(v_avail.global_remaining, 0), v_product.name;
    end if;
    if v_avail.group_remaining is not null and v_item.quantity > v_avail.group_remaining then
      raise exception 'Your group can only order % more of "%"', greatest(v_avail.group_remaining, 0), v_product.name;
    end if;
    v_total := v_total + v_product.points * v_item.quantity;
  end loop;

  select g.points_balance,
         coalesce((select sum(o.total_points) from public.order_orders o where o.group_id = g.id), 0)
  into v_balance, v_spent
  from public.order_groups g where g.id = p_group_id;

  if v_total > v_balance - v_spent then
    raise exception 'Not enough points: this order costs % and your group has % left',
      v_total, greatest(v_balance - v_spent, 0);
  end if;

  insert into public.order_orders (group_id, total_points) values (p_group_id, v_total::int) returning id into v_order_id;

  insert into public.order_order_items (order_id, product_id, quantity, point_price)
  select v_order_id, (e->>'product_id')::uuid, (e->>'quantity')::int, p.points
  from jsonb_array_elements(v_norm) e
  join public.order_products p on p.id = (e->>'product_id')::uuid;

  return v_order_id;
end
$fn$;

-- ---------- Analytics view gains the team number ----------
drop view if exists public.order_group_spend;
create view public.order_group_spend with (security_invoker = true) as
  select g.id as group_id, g.name as group_name, g.team_number,
         coalesce(sum(o.total_points), 0)::int as points_spent,
         count(o.id)::int as order_count,
         count(o.id) filter (where o.status <> 'completed')::int as active_orders,
         g.points_balance,
         (g.points_balance - coalesce(sum(o.total_points), 0))::numeric(12,2) as points_remaining
  from public.order_groups g
  left join public.order_orders o on o.group_id = g.id
  group by g.id, g.name, g.team_number, g.points_balance
  order by g.team_number nulls last, g.name;

-- ---------- The status lock learns about refunds ----------
-- Unchanged for everyone else: only an admin, or refund_item() itself, may
-- touch anything on an order other than its status.
create or replace function public.orders_status_only()
returns trigger language plpgsql as $fn$
begin
  if coalesce(current_setting('app.recalculating_order', true), '') <> '1'
     and not public.is_admin()
     and (
       new.group_id <> old.group_id
       or new.total_points <> old.total_points
       or new.created_at <> old.created_at
     )
  then
    raise exception 'Only status may be updated';
  end if;
  return new;
end
$fn$;

drop trigger if exists orders_status_only on public.order_orders;
create trigger orders_status_only before update on public.order_orders
  for each row execute function public.orders_status_only();

-- ---------- Row Level Security for the new tables ----------
alter table public.order_settings enable row level security;
alter table public.order_points_ledger enable row level security;

drop policy if exists "settings: public read" on public.order_settings;
create policy "settings: public read" on public.order_settings for select using (true);
drop policy if exists "settings: admin write" on public.order_settings;
create policy "settings: admin write" on public.order_settings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ledger: public read" on public.order_points_ledger;
create policy "ledger: public read" on public.order_points_ledger for select using (true);

-- Order lines are edited only through refund_item(), which is security definer.
do $pub$
begin
  alter publication supabase_realtime add table public.order_settings;
exception when duplicate_object then null;
end
$pub$;

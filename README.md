# Craft Market — point-based ordering system

Next.js (App Router) + Tailwind + Zustand + Supabase. Spec: [order-system.md](order-system.md).

## Setup

1. Create a Supabase project.
2. In the Supabase SQL editor, run [supabase/schema.sql](supabase/schema.sql) (tables, RLS, RPCs, realtime, seed products). If you ran an older version of the schema before the tables were prefixed, run [supabase/migrate_rename.sql](supabase/migrate_rename.sql) first, then `schema.sql` again.
3. Create the admin user: **Authentication → Users → Add user** (email + password, auto-confirm), then run:
   ```sql
   update public.order_profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@example.com');
   ```
4. Fill in `.env` with your project URL and anon/publishable key (**Project Settings → API**).
5. `npm install` then `npm run dev`.

## Routes

| Route | Who | Notes |
| --- | --- | --- |
| `/` | Buyer | Pick a group from the dropdown (no login). |
| `/market`, `/cart` | Buyer | Browse, add to cart, checkout. Cart persists in localStorage per browser. |
| `/seller`, `/seller/[id]` | Seller | Public, no login. Live order feed grouped by team, filterable by team and status; update status, refund lines. |
| `/admin/login` | Admin | Email + password (Supabase Auth). Any number of admins; see below. |
| `/admin`, `/admin/groups`, `/admin/products`, `/admin/points` | Admin | Overview, teams, products, scoring import and export. Guarded by `src/proxy.ts`. |
| `/board` | Anyone | Projector view. Two slides: the points board and a scan-to-order QR. |

## Business rules (as implemented)

- Each team has a points balance. `place_order()` refuses an order that costs more than the balance minus what the team has already spent.
- `max_per_group` is a **lifetime** limit across all of a group's orders.
- `global_inventory`: non-rental units are consumed forever; rental units return to stock when the seller marks the order **Completed**.
- Validation runs client-side for instant feedback and again server-side inside the `place_order()` RPC (atomic, with a lock so two groups can't both take the last unit).
- Sellers have no login, so anyone with the URL can change order status; a DB trigger prevents changing anything other than `status` without an admin session.

## Admins

Admin is a role on a Supabase Auth account, so there can be any number of them and nothing
needs configuring in the app. To add one:

1. **Authentication -> Users -> Add user** in the Supabase dashboard. Tick *Auto Confirm User*,
   or the account cannot sign in.
2. Promote it, because the signup trigger gives every new account the `buyer` role:

```
npm run db -- "update public.order_profiles set role = 'admin' where id = (select id from auth.users where email = 'them@example.com')"
```

To remove an admin, delete the user in the dashboard. Their `order_profiles` row goes with them,
since the foreign key cascades. Groups, products and orders belong to no user and are untouched.

Signing in with an account that exists but is not an admin lands back on the login page saying so;
`src/proxy.ts` guards every `/admin` route.

## Running SQL

`npm run db` applies SQL straight to the database, so migrations do not have to go through the
dashboard.

```
npm run db -- supabase/migrate_event_ops.sql
npm run db -- "select count(*) from order_groups"
```

It needs `SUPABASE_DB_URL` in `.env`, taken from **Project Settings -> Database -> Connection
string -> URI**. Use the **Session pooler** string on port 5432: the transaction pooler on 6543
cannot run the DDL in these migration files, and the direct connection needs IPv6.

An argument that is an existing path runs as a file; anything else is treated as SQL,
so no flag is needed and it behaves the same in PowerShell and bash.

A whole file runs as one implicit transaction, so if any statement fails nothing is applied. The
connection string contains your database password; it is never printed, and `.env` is gitignored.

## Working with the scoring system

The two systems exchange plain CSV. Both panels live on `/admin/points`.

**In.** The scoring system's Export points panel writes `Team number,Team name,Total points`.
Importing replaces each team's balance, so it is safe to run again after every challenge.
Unknown team numbers create the team; a team whose name changed in scoring is renamed here.

**Out.** The Export spend panel writes `team,points`: team number first, points last, which is
exactly what the scoring system's Spend panel reads. Every order counts, whatever its status.
Teams with no team number are left out and named on screen, because scoring cannot match them.

`src/lib/csv.ts` mirrors the scoring system's `lib/scoring/csv.ts` on purpose. Keep them in step.

## Design notes

One theme, light, locked at the page level. No section inverts.

- **Paper is the ground.** `sand-*` carries page, cards and wells; `line-*` the hairlines.
  Cards sit *above* the page, so a card is whiter than what surrounds it.
- **Ink is warm, never grey.** `ink-900` through `ink-400`, all brown-black rather than neutral.
- **Poster colour, used sparingly.** Vermillion is the only action colour: every primary button
  and nothing else. Saffron, jade and bougainvillea are semantic only, for rentals and attention,
  positive figures, and negative figures or destructive actions.
- **One colour field per screen.** The `.sunset` wash, the poster's coral-to-gold sky, appears
  behind the masthead and nowhere else. `public/melaka-street.webp` is the banner on the entry page.
- **Contrast.** Every text-on-background pair clears WCAG AA at 4.5:1. The `-600` step of each
  accent is the readable one on paper; the lighter steps are for fills only.
- **Radius.** Cards `1rem`, fields `0.625rem`, buttons and tabs full pill.
- **Type.** Playfair Display for display type only, Plus Jakarta Sans for UI, JetBrains Mono for
  every number, so columns of points line up and do not jitter as they tick.
- **Navigation.** Top bar on laptop, thumb-reachable tab bar below `md`. Same content either way.

## Projector

`/board` is public, so the URL opens on any machine. The Present button on `/admin` opens it in a
new tab; the control strip at the bottom has a fullscreen toggle.

- **Points slide.** Ten teams per screen at most, type scaled to how many rows are showing. Pages
  advance every 12 seconds and always complete the full cycle before starting again.
- **Scan slide.** The poster, a large buyer QR, and the URL with a copy button.
- Move between slides with the control strip or the left and right arrow keys. Only the points
  slide rotates, and leaving it pauses the cycle where it stands.

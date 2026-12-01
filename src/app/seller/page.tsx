"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CaretRight, Timer, Trash } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { Group, Order, OrderStatus, RentalOut } from "@/lib/types";
import { ORDER_STATUSES, fmtPoints, orderCode } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
  MiniButton,
  SectionTitle,
  Select,
  Shell,
  statusTone,
} from "@/components/Shell";

export default function SellerPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [groups, setGroups] = useState<Record<string, Group>>({});
  const [rentals, setRentals] = useState<RentalOut[]>([]);
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [o, g, r] = await Promise.all([
      supabase.from("order_orders").select("*").order("created_at", { ascending: false }),
      supabase.from("order_groups").select("*"),
      supabase.from("order_rentals_out").select("*"),
    ]);
    if (o.error) return setError(o.error.message);
    if (g.error) return setError(g.error.message);
    setOrders(o.data ?? []);
    setGroups(Object.fromEntries((g.data ?? []).map((x: Group) => [x.id, x])));
    if (!r.error) setRentals((r.data ?? []) as RentalOut[]);
  }, []);

  useEffect(() => {
    load();
    const supabase = createClient();
    const channel = supabase
      .channel("orders-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_orders" }, () => load())
      .subscribe((status: string) => setLive(status === "SUBSCRIBED"));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const setStatus = async (id: string, status: OrderStatus) => {
    const { error } = await createClient().from("order_orders").update({ status }).eq("id", id);
    if (error) setError(error.message);
    else load();
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const deleteSelected = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (
      !window.confirm(
        `Delete ${ids.length} order${ids.length === 1 ? "" : "s"}? The points go back to the team. This cannot be undone.`,
      )
    )
      return;
    setDeleting(true);
    setError(null);
    const { error } = await createClient().from("order_orders").delete().in("id", ids);
    if (error) setError(error.message);
    else setSelected(new Set());
    setDeleting(false);
    load();
  };

  const visible = orders.filter(
    (o) =>
      (filter === "all" || o.status === filter) &&
      (teamFilter === "all" || o.group_id === teamFilter),
  );
  const allVisibleSelected = visible.length > 0 && visible.every((o) => selected.has(o.id));

  /** Teams that actually have orders, by number where they have one. */
  const teamOptions = useMemo(
    () =>
      Object.values(groups)
        .filter((g) => orders.some((o) => o.group_id === g.id))
        .sort((a, b) => {
          if (a.team_number != null && b.team_number != null) return a.team_number - b.team_number;
          if (a.team_number != null) return -1;
          if (b.team_number != null) return 1;
          return a.name.localeCompare(b.name, undefined, { numeric: true });
        }),
    [groups, orders],
  );

  const groupIds = useMemo(() => {
    const byGroup = new Set(visible.map((o) => o.group_id));
    return [...byGroup].sort((a, b) => {
      const ga = groups[a];
      const gb = groups[b];
      if (ga?.team_number != null && gb?.team_number != null) return ga.team_number - gb.team_number;
      return (ga?.name ?? "").localeCompare(gb?.name ?? "", undefined, { numeric: true });
    });
  }, [visible, groups]);

  return (
    <Shell
      title="Seller desk"
      wide
      right={<Badge tone={live ? "good" : "warn"}>{live ? "Live" : "Connecting"}</Badge>}
    >
      <ErrorText>{error}</ErrorText>

      {rentals.length > 0 && <RentalsOut rentals={rentals} />}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["all", ...ORDER_STATUSES] as const).map((s) => {
          const n = s === "all" ? orders.length : orders.filter((o) => o.status === s).length;
          return (
            <MiniButton
              key={s}
              onClick={() => setFilter(s)}
              className={filter === s ? "!bg-vermillion-600 !text-white" : ""}
            >
              {s === "all" ? "All" : cap(s)}
              <span className="tabular font-mono opacity-70">{n}</span>
            </MiniButton>
          );
        })}

        <label className="ml-auto flex items-center gap-2 text-xs text-ink-500">
          <span className="whitespace-nowrap">Team</span>
          <Select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter orders by team"
            className="min-w-[11rem] !py-2 text-sm"
          >
            <option value="all">All teams ({orders.length})</option>
            {teamOptions.map((g) => (
              <option key={g.id} value={g.id}>
                {g.team_number != null ? `${g.team_number}. ` : ""}
                {g.name} ({orders.filter((o) => o.group_id === g.id).length})
              </option>
            ))}
          </Select>
        </label>
      </div>

      {visible.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-ink-500">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={(e) =>
                setSelected(e.target.checked ? new Set(visible.map((o) => o.id)) : new Set())
              }
              className="h-4 w-4 accent-[var(--color-vermillion-500)]"
            />
            Select all shown
          </label>
          {selected.size > 0 && (
            <Button variant="danger" onClick={deleteSelected} disabled={deleting}>
              <Trash size={16} weight="bold" />
              {deleting ? "Deleting" : `Delete ${selected.size}`}
            </Button>
          )}
        </div>
      )}

      {groupIds.length === 0 ? (
        <Empty>
          {orders.length === 0 ? (
            "No orders yet. They appear here the moment a team checks out."
          ) : (
            <>
              Nothing matches this filter.{" "}
              <button
                onClick={() => {
                  setFilter("all");
                  setTeamFilter("all");
                }}
                className="font-semibold text-vermillion-600 underline underline-offset-2"
              >
                Show every order
              </button>
            </>
          )}
        </Empty>
      ) : (
        <div className="space-y-7">
          {groupIds.map((gid) => {
            const g = groups[gid];
            const rows = visible.filter((o) => o.group_id === gid);
            return (
              <section key={gid}>
                <SectionTitle
                  aside={
                    <span className="tabular font-mono text-xs text-ink-400">
                      {rows.length} order{rows.length === 1 ? "" : "s"}
                    </span>
                  }
                >
                  {g?.team_number != null && (
                    <span className="tabular mr-2 font-mono text-saffron-400">
                      {g.team_number}
                    </span>
                  )}
                  {g?.name ?? "Unknown team"}
                </SectionTitle>

                <ul className="space-y-2">
                  {rows.map((o) => (
                    <Card
                      as="li"
                      key={o.id}
                      className={`p-3 transition-shadow duration-300 ease-settle sm:p-4 ${
                        selected.has(o.id) ? "ring-2 ring-[var(--color-bougain-400)]" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                        <input
                          type="checkbox"
                          aria-label={`Select order ${orderCode(o.code)}`}
                          checked={selected.has(o.id)}
                          onChange={() => toggle(o.id)}
                          className="h-4 w-4 shrink-0 accent-[var(--color-vermillion-500)]"
                        />
                        <Link
                          href={`/seller/${o.id}`}
                          className="group flex min-w-0 flex-1 items-center gap-3"
                        >
                          <span className="tabular font-mono text-lg font-bold text-ink-900">
                            {orderCode(o.code)}
                          </span>
                          <span className="tabular font-mono text-sm text-saffron-600">
                            {fmtPoints(o.total_points)} pts
                          </span>
                          <span className="tabular hidden font-mono text-xs text-ink-400 sm:inline">
                            {new Date(o.created_at).toLocaleTimeString()}
                          </span>
                          <CaretRight
                            size={14}
                            className="text-ink-400 transition-transform duration-300 ease-settle group-hover:translate-x-0.5"
                          />
                        </Link>
                        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                          <Badge tone={statusTone(o.status)}>{cap(o.status)}</Badge>
                          {ORDER_STATUSES.filter((s) => s !== o.status).map((s) => (
                            <MiniButton key={s} onClick={() => setStatus(o.id, s)}>
                              {cap(s)}
                            </MiniButton>
                          ))}
                        </div>
                      </div>
                    </Card>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

/** Which rented tools are out, and how long they have been gone. */
function RentalsOut({ rentals }: { rentals: RentalOut[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <Card className="mb-6 border-saffron-400/40 bg-saffron-50">
      <SectionTitle
        aside={
          <span className="tabular font-mono text-xs text-ink-400">
            {rentals.reduce((n, r) => n + r.quantity, 0)} out
          </span>
        }
      >
        <span className="inline-flex items-center gap-2">
          <Timer size={20} weight="bold" className="text-saffron-400" />
          Rentals out
        </span>
      </SectionTitle>

      <ul className="flex flex-wrap gap-2">
        {rentals
          .slice()
          .sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at))
          .map((r) => {
            const mins = Math.floor((now - +new Date(r.created_at)) / 60000);
            const over = mins > r.rental_minutes;
            return (
              <li
                key={`${r.order_id}-${r.product_id}`}
                className={`seam flex items-center gap-2.5 rounded-full py-2 pl-3 pr-4 text-sm ${
                  over ? "bg-bougain-50" : "bg-sand-200"
                }`}
              >
                <span className="tabular font-mono text-xs text-ink-400">
                  {orderCode(r.order_code)}
                </span>
                <span className="font-semibold text-ink-900">
                  {r.quantity > 1 ? `${r.quantity}x ` : ""}
                  {r.product_name}
                </span>
                <span className="text-xs text-ink-500">{r.group_name}</span>
                <span
                  className={`tabular font-mono text-xs font-bold ${
                    over ? "text-bougain-600" : "text-jade-600"
                  }`}
                >
                  {mins}m
                </span>
              </li>
            );
          })}
      </ul>
      <p className="mt-3 text-xs text-ink-400">
        A tool returns to stock when its order is marked Completed.
      </p>
    </Card>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

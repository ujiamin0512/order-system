"use client";

import { useCallback, useEffect, useState } from "react";
import { DownloadSimple, Lock, LockOpen, MonitorPlay, Warning } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { EventSettings, GroupSpend } from "@/lib/types";
import { fmtPoints } from "@/lib/types";
import {
  Button,
  Card,
  Empty,
  ErrorText,
  Input,
  MiniButton,
  SectionTitle,
  Shell,
  Stat,
  TableWrap,
} from "@/components/Shell";
import { AdminSignOut } from "@/components/AdminNav";
import { adminNav } from "@/components/nav";
import { AccessLinks } from "@/components/AccessLinks";
import { download, toCsv } from "@/lib/csv";

/** Accepts "12", "12.5", "12,5"; returns a non-negative number to 2 dp, or null. */
function parsePoints(value: string): number | null {
  const n = Number(value.trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

export default function AdminAnalyticsPage() {
  const [rows, setRows] = useState<GroupSpend[]>([]);
  const [settings, setSettings] = useState<EventSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [bulk, setBulk] = useState("");
  const [dumping, setDumping] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [r, s] = await Promise.all([
      supabase.from("order_group_spend").select("*"),
      supabase.from("order_settings").select("*").maybeSingle(),
    ]);
    if (r.error) setError(r.error.message);
    else setRows((r.data ?? []) as GroupSpend[]);
    if (!s.error) setSettings((s.data as EventSettings | null) ?? null);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    load();
    const ch = supabase
      .channel("admin-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "order_orders" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  const toggleMarket = async () => {
    if (!settings) return;
    const next = !settings.market_open;
    if (
      next === false &&
      !window.confirm("Close the market? Teams can still browse, but no new orders go through.")
    )
      return;
    setError(null);
    const { error } = await createClient()
      .from("order_settings")
      .update({ market_open: next, updated_at: new Date().toISOString() })
      .eq("id", true);
    if (error) setError(error.message);
    else load();
  };

  const resetAll = async () => {
    if (
      !window.confirm(
        "Reset ALL group points? This deletes every order for every group and cannot be undone.",
      )
    )
      return;
    setResetting(true);
    setError(null);
    const { error } = await createClient()
      .from("order_orders")
      .delete()
      .gte("created_at", "1970-01-01");
    if (error) setError(error.message);
    setResetting(false);
  };

  const saveBalance = async (groupId: string, value: string) => {
    const n = parsePoints(value);
    if (n === null) return setError("Points must be a number of 0 or more, up to 2 decimals");
    setSavingId(groupId);
    setError(null);
    const { data, error } = await createClient()
      .from("order_groups")
      .update({ points_balance: n })
      .eq("id", groupId)
      .select("id");
    if (error) setError(error.message);
    else if (!data || data.length === 0)
      setError(
        "The database rejected the save (0 rows updated). Check that your account has role = admin in order_profiles.",
      );
    else {
      setDrafts((d) => {
        const next = { ...d };
        delete next[groupId];
        return next;
      });
      await load();
    }
    setSavingId(null);
  };

  const setAllBalances = async () => {
    const n = parsePoints(bulk);
    if (n === null) return setError("Points must be a number of 0 or more, up to 2 decimals");
    if (!window.confirm(`Set every team's points to ${n}?`)) return;
    setError(null);
    const { data, error } = await createClient()
      .from("order_groups")
      .update({ points_balance: n })
      .gte("created_at", "1970-01-01")
      .select("id");
    if (error) setError(error.message);
    else if (!data || data.length === 0)
      setError("The database rejected the save (0 rows updated). Check your admin role.");
    else {
      setBulk("");
      setDrafts({});
      await load();
    }
  };

  /** Every order line, for the record, after the event. */
  const dumpOrders = async () => {
    setDumping(true);
    setError(null);
    const { data, error } = await createClient()
      .from("order_order_items")
      .select(
        "quantity, point_price, order_products(name), order_orders(code, status, created_at, order_groups(name, team_number))",
      );
    setDumping(false);
    if (error) return setError(error.message);

    type Row = {
      quantity: number;
      point_price: number;
      order_products: { name: string } | null;
      order_orders: {
        code: number | null;
        status: string;
        created_at: string;
        order_groups: { name: string; team_number: number | null } | null;
      } | null;
    };

    const lines = (data ?? []) as unknown as Row[];
    const csv = toCsv(
      ["Order", "Team number", "Team name", "Status", "Placed at", "Item", "Quantity", "Points each", "Points total"],
      lines
        .slice()
        .sort((a, b) => (a.order_orders?.code ?? 0) - (b.order_orders?.code ?? 0))
        .map((l) => [
          l.order_orders?.code ?? "",
          l.order_orders?.order_groups?.team_number ?? "",
          l.order_orders?.order_groups?.name ?? "",
          l.order_orders?.status ?? "",
          l.order_orders ? new Date(l.order_orders.created_at).toLocaleString() : "",
          l.order_products?.name ?? "",
          l.quantity,
          l.point_price,
          l.quantity * l.point_price,
        ]),
    );
    download(`orders-${stamp()}.csv`, csv);
  };

  const totalPoints = rows.reduce((n, r) => n + r.points_spent, 0);
  const totalOrders = rows.reduce((n, r) => n + r.order_count, 0);
  const activeOrders = rows.reduce((n, r) => n + r.active_orders, 0);
  const overspent = rows.filter((r) => Number(r.points_remaining) < 0);
  const open = settings?.market_open ?? true;

  return (
    <Shell title="Overview" nav={adminNav} right={<AdminSignOut />} wide>
      <ErrorText>{error}</ErrorText>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Points spent" value={fmtPoints(totalPoints)} />
        <Stat label="Active orders" value={activeOrders} />
        <Stat label="Total orders" value={totalOrders} />
      </div>

      <Card className="mb-6 flex flex-wrap items-center gap-3">
        <button
          onClick={toggleMarket}
          disabled={!settings}
          className={`flex min-h-[44px] items-center gap-2.5 rounded-full px-4 text-sm font-semibold transition-all duration-500 ease-settle active:scale-[0.98] disabled:opacity-50 ${
            open
              ? "bg-jade-50 text-jade-600 hover:bg-jade-500/15"
              : "bg-bougain-50 text-bougain-600 hover:bg-bougain-500/15"
          }`}
        >
          {open ? <LockOpen size={17} weight="bold" /> : <Lock size={17} weight="bold" />}
          Market is {open ? "open" : "closed"}
        </button>
        <span className="text-xs text-ink-400">
          {open ? "Tap to stop taking new orders." : "Tap to start taking orders again."}
        </span>

        <div className="ml-auto flex flex-wrap gap-2">
          <a href="/board" target="_blank" rel="noreferrer">
            <Button variant="secondary">
              <MonitorPlay size={17} weight="bold" />
              Present
            </Button>
          </a>
          <Button variant="secondary" onClick={dumpOrders} disabled={dumping || totalOrders === 0}>
            <DownloadSimple size={17} weight="bold" />
            {dumping ? "Preparing" : "Order dump"}
          </Button>
        </div>
      </Card>

      {overspent.length > 0 && (
        <p className="seam mb-6 flex items-start gap-2.5 rounded-[--radius-card] bg-bougain-50 px-4 py-3 text-sm text-bougain-600">
          <Warning size={18} weight="bold" className="mt-0.5 shrink-0" />
          <span>
            {overspent.map((r) => r.group_name).join(", ")}{" "}
            {overspent.length === 1 ? "is" : "are"} below zero. That can only happen if points were
            lowered after the orders were placed.
          </span>
        </p>
      )}

      <div className="mb-6">
        <AccessLinks />
      </div>

      <Card>
        <SectionTitle
          aside={
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                step="0.01"
                placeholder="Give all teams"
                value={bulk}
                onChange={(e) => setBulk(e.target.value)}
                className="w-36"
              />
              <MiniButton onClick={setAllBalances} disabled={bulk === "" || rows.length === 0}>
                Apply
              </MiniButton>
            </div>
          }
        >
          Teams
        </SectionTitle>

        {rows.length === 0 ? (
          <Empty>No teams yet. Import them from the scoring system on the Points page.</Empty>
        ) : (
          <>
            {/* Laptop: one row per team. */}
            <TableWrap>
              <table className="hidden w-full min-w-[640px] text-sm md:table">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-[0.14em] text-ink-400">
                    <th className="pb-3 font-medium">Team</th>
                    <th className="pb-3 text-right font-medium">Points given</th>
                    <th className="pb-3 text-right font-medium">Spent</th>
                    <th className="pb-3 text-right font-medium">Remaining</th>
                    <th className="pb-3 text-right font-medium">Active</th>
                    <th className="pb-3 text-right font-medium">Orders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-200/60">
                  {rows.map((r) => (
                    <tr key={r.group_id}>
                      <td className="py-2.5">
                        {r.team_number != null && (
                          <span className="tabular mr-2 font-mono text-saffron-400">
                            {r.team_number}
                          </span>
                        )}
                        <span className="text-ink-800">{r.group_name}</span>
                      </td>
                      <td className="py-2.5 text-right">
                        <BalanceEditor
                          value={drafts[r.group_id] ?? fmtPoints(Number(r.points_balance))}
                          dirty={
                            drafts[r.group_id] !== undefined &&
                            drafts[r.group_id] !== fmtPoints(Number(r.points_balance))
                          }
                          saving={savingId === r.group_id}
                          onChange={(v) => setDrafts((d) => ({ ...d, [r.group_id]: v }))}
                          onSave={(v) => saveBalance(r.group_id, v)}
                        />
                      </td>
                      <td className="tabular py-2.5 text-right font-mono text-ink-700">
                        {fmtPoints(r.points_spent)}
                      </td>
                      <td
                        className={`tabular py-2.5 text-right font-mono font-bold ${
                          Number(r.points_remaining) < 0 ? "text-bougain-600" : "text-jade-600"
                        }`}
                      >
                        {fmtPoints(Number(r.points_remaining))}
                      </td>
                      <td className="tabular py-2.5 text-right font-mono text-ink-500">
                        {r.active_orders}
                      </td>
                      <td className="tabular py-2.5 text-right font-mono text-ink-500">
                        {r.order_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>

            {/* Phone: the same figures, stacked, never scrolling sideways. */}
            <ul className="space-y-3 md:hidden">
              {rows.map((r) => (
                <li key={r.group_id} className="seam rounded-[--radius-field] bg-sand-200/60 p-3">
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <p className="font-semibold text-ink-900">
                      {r.team_number != null && (
                        <span className="tabular mr-1.5 font-mono text-saffron-400">
                          {r.team_number}
                        </span>
                      )}
                      {r.group_name}
                    </p>
                    <p
                      className={`tabular font-mono text-lg font-bold ${
                        Number(r.points_remaining) < 0 ? "text-bougain-600" : "text-jade-600"
                      }`}
                    >
                      {fmtPoints(Number(r.points_remaining))}
                    </p>
                  </div>
                  <div className="mb-3 flex gap-4 text-xs text-ink-400">
                    <span className="tabular font-mono">
                      Spent {fmtPoints(r.points_spent)}
                    </span>
                    <span className="tabular font-mono">{r.order_count} orders</span>
                    <span className="tabular font-mono">{r.active_orders} active</span>
                  </div>
                  <BalanceEditor
                    value={drafts[r.group_id] ?? fmtPoints(Number(r.points_balance))}
                    dirty={
                      drafts[r.group_id] !== undefined &&
                      drafts[r.group_id] !== fmtPoints(Number(r.points_balance))
                    }
                    saving={savingId === r.group_id}
                    onChange={(v) => setDrafts((d) => ({ ...d, [r.group_id]: v }))}
                    onSave={(v) => saveBalance(r.group_id, v)}
                  />
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="mt-5 border-t border-line-200 pt-4">
          <Button variant="danger" onClick={resetAll} disabled={resetting || totalOrders === 0}>
            {resetting ? "Resetting" : "Delete every order"}
          </Button>
          <p className="mt-2 text-xs text-ink-400">
            Points given stay as they are. Only the spending is cleared.
          </p>
        </div>
      </Card>
    </Shell>
  );
}

function BalanceEditor({
  value,
  dirty,
  saving,
  onChange,
  onSave,
}: {
  value: string;
  dirty: boolean;
  saving: boolean;
  onChange: (v: string) => void;
  onSave: (v: string) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      <Input
        type="number"
        min={0}
        step="0.01"
        aria-label="Points given"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onSave(e.currentTarget.value);
        }}
        className="tabular w-28 text-right font-mono"
      />
      {dirty && (
        <MiniButton onClick={() => onSave(value)} disabled={saving}>
          {saving ? "Saving" : "Save"}
        </MiniButton>
      )}
    </div>
  );
}

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

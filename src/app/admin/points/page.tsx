"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, DownloadSimple, Warning } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { GroupSpend, LedgerEntry } from "@/lib/types";
import { fmtPoints } from "@/lib/types";
import { download, parsePoints, toCsv } from "@/lib/csv";
import {
  Button,
  Card,
  Empty,
  ErrorText,
  Field,
  Input,
  SectionTitle,
  Shell,
  TableWrap,
  Textarea,
} from "@/components/Shell";
import { AdminSignOut } from "@/components/AdminNav";
import { adminNav } from "@/components/nav";

export default function AdminPointsPage() {
  const [rows, setRows] = useState<GroupSpend[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [r, l] = await Promise.all([
      supabase.from("order_group_spend").select("*"),
      supabase.from("order_points_ledger").select("*").order("created_at", { ascending: false }).limit(40),
    ]);
    if (r.error) setError(r.error.message);
    else setRows((r.data ?? []) as GroupSpend[]);
    if (!l.error) setLedger((l.data ?? []) as LedgerEntry[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell title="Points" nav={adminNav} right={<AdminSignOut />} wide>
      <ErrorText>{error}</ErrorText>

      <p className="mb-6 max-w-[62ch] text-sm leading-relaxed text-ink-500">
        Points come in from the scoring system and spending goes back to it. Both panels speak the
        same CSV the scoring system already writes and reads, so nothing needs editing by hand.
      </p>

      <div className="space-y-6">
        <ImportPanel rows={rows} onDone={load} />
        <ExportPanel rows={rows} />
        <LedgerPanel entries={ledger} rows={rows} onDone={load} />
      </div>
    </Shell>
  );
}

/* ------------------------------------------------------------------ */
/* Import: scoring -> order                                            */
/* ------------------------------------------------------------------ */

function ImportPanel({ rows, onDone }: { rows: GroupSpend[]; onDone: () => void }) {
  const [text, setText] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const parsed = useMemo(() => (text.trim() ? parsePoints(text) : null), [text]);

  const byNumber = useMemo(() => {
    const m = new Map<number, GroupSpend>();
    for (const r of rows) if (r.team_number != null) m.set(r.team_number, r);
    return m;
  }, [rows]);

  const preview = useMemo(
    () =>
      (parsed?.rows ?? []).map((r) => {
        const existing = byNumber.get(r.number);
        return {
          ...r,
          existingName: existing?.group_name ?? null,
          was: existing ? Number(existing.points_balance) : null,
          spent: existing ? Number(existing.points_spent) : 0,
        };
      }),
    [parsed, byNumber],
  );

  /** A team that has already spent more than the incoming figure would go negative. */
  const wouldGoNegative = preview.filter((p) => p.spent > p.points);

  const readFile = async (f: File | undefined) => {
    if (f) setText(await f.text());
  };

  const run = async () => {
    if (!parsed?.rows.length) return;
    setBusy(true);
    setError(null);
    setDone(null);
    const { data, error } = await createClient().rpc("import_points", {
      p_rows: parsed.rows,
      p_label: label.trim() || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    const r = data as { created: number; updated: number; renamed: number };
    setDone(
      [
        `${r.updated} team${r.updated === 1 ? "" : "s"} updated`,
        r.created ? `${r.created} created` : null,
        r.renamed ? `${r.renamed} renamed` : null,
      ]
        .filter(Boolean)
        .join(", "),
    );
    setText("");
    setLabel("");
    onDone();
  };

  return (
    <Card className="space-y-5">
      <SectionTitle
        aside={
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-400">
            <ArrowDown size={13} weight="bold" />
            from scoring
          </span>
        }
      >
        Import points
      </SectionTitle>

      <p className="max-w-[62ch] text-sm leading-relaxed text-ink-500">
        Paste the scoring system&apos;s points export. The first column is the team number and the
        last is the points; a name in between is used for teams this system has not seen yet.
        Importing replaces each team&apos;s points, so it is safe to run again after every
        challenge.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Batch name" hint="Optional. Shows up in the ledger below.">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. After station 3"
          />
        </Field>
        <Field label="CSV file">
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={(e) => readFile(e.target.files?.[0])}
            className="block w-full text-xs text-ink-500 file:mr-2 file:rounded-full file:border-0 file:bg-line-200 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink-800"
          />
        </Field>
      </div>

      <Field label="Or paste the rows">
        <Textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Team number,Team name,Total points\n1,Hang Tuah,340\n2,Hang Jebat,295"}
        />
      </Field>

      {parsed?.errors.map((e) => (
        <p key={e} className="text-xs text-bougain-600">
          {e}
        </p>
      ))}

      {preview.length > 0 && (
        <TableWrap>
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-[0.14em] text-ink-400">
                <th className="pb-3 font-medium">Team</th>
                <th className="pb-3 text-right font-medium">Now</th>
                <th className="pb-3 text-right font-medium">Becomes</th>
                <th className="pb-3 text-right font-medium">Already spent</th>
                <th className="pb-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line-200/60">
              {preview.map((p) => (
                <tr key={p.number}>
                  <td className="py-2.5">
                    <span className="tabular mr-2 font-mono text-saffron-400">{p.number}</span>
                    <span className="text-ink-800">
                      {p.name ?? p.existingName ?? `Team ${p.number}`}
                    </span>
                  </td>
                  <td className="tabular py-2.5 text-right font-mono text-ink-400">
                    {p.was === null ? "-" : fmtPoints(p.was)}
                  </td>
                  <td className="tabular py-2.5 text-right font-mono font-bold text-ink-900">
                    {fmtPoints(p.points)}
                  </td>
                  <td className="tabular py-2.5 text-right font-mono text-ink-500">
                    {fmtPoints(p.spent)}
                  </td>
                  <td className="py-2.5 pl-3 text-xs">
                    {p.was === null ? (
                      <span className="text-jade-600">New team</span>
                    ) : p.name && p.existingName && p.name !== p.existingName ? (
                      <span className="text-saffron-600">Renamed from {p.existingName}</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      {wouldGoNegative.length > 0 && (
        <p className="seam flex items-start gap-2.5 rounded-[--radius-field] bg-bougain-50 px-4 py-3 text-sm text-bougain-600">
          <Warning size={17} weight="bold" className="mt-0.5 shrink-0" />
          <span>
            {wouldGoNegative.map((p) => p.name ?? `Team ${p.number}`).join(", ")} already spent more
            than the incoming figure. Those teams will sit below zero until they are refunded.
          </span>
        </p>
      )}

      <ErrorText>{error}</ErrorText>
      {done && (
        <p className="flex items-center gap-2 text-sm text-jade-600">
          <Check size={16} weight="bold" />
          {done}.
        </p>
      )}

      <Button onClick={run} disabled={busy || !parsed?.rows.length}>
        {busy ? "Importing" : `Import ${preview.length || ""} team${preview.length === 1 ? "" : "s"}`.trim()}
      </Button>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Export: order -> scoring                                            */
/* ------------------------------------------------------------------ */

function ExportPanel({ rows }: { rows: GroupSpend[] }) {
  const [copied, setCopied] = useState(false);

  const numbered = rows.filter((r) => r.team_number != null);
  const unnumbered = rows.filter((r) => r.team_number == null);

  const csv = useMemo(
    () =>
      toCsv(
        ["team", "points"],
        numbered
          .slice()
          .sort((a, b) => (a.team_number ?? 0) - (b.team_number ?? 0))
          .map((r) => [r.team_number!, r.points_spent]),
      ),
    [numbered],
  );

  const batch = `order-export-${hhmm()}`;
  const total = numbered.reduce((n, r) => n + r.points_spent, 0);

  const copy = () => {
    navigator.clipboard?.writeText(csv);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <Card className="space-y-5">
      <SectionTitle
        aside={
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-400">
            <ArrowUp size={13} weight="bold" />
            to scoring
          </span>
        }
      >
        Export spend
      </SectionTitle>

      <p className="max-w-[62ch] text-sm leading-relaxed text-ink-500">
        Every order placed, whatever its status, totalled per team. Drop this straight into the
        scoring system&apos;s Spend panel. Name the batch{" "}
        <code className="rounded bg-sand-200 px-1.5 py-0.5 font-mono text-xs text-saffron-600">
          {batch}
        </code>{" "}
        there, so a repeat import is easy to spot and delete.
      </p>

      <div className="flex flex-wrap gap-4 text-sm">
        <Figure label="Teams" value={String(numbered.length)} />
        <Figure label="Points spent" value={fmtPoints(total)} />
      </div>

      {numbered.length === 0 ? (
        <Empty>No team has a number yet, so there is nothing scoring can match.</Empty>
      ) : (
        <pre className="tabular seam max-h-56 overflow-auto rounded-[--radius-field] bg-sand-100/70 p-4 font-mono text-xs leading-relaxed text-ink-700">
          {csv}
        </pre>
      )}

      {unnumbered.length > 0 && (
        <p className="seam flex items-start gap-2.5 rounded-[--radius-field] bg-saffron-50 px-4 py-3 text-sm text-saffron-600">
          <Warning size={17} weight="bold" className="mt-0.5 shrink-0" />
          <span>
            Left out, because they have no team number: {unnumbered.map((r) => r.group_name).join(", ")}.
            Give them one on the Groups page.
          </span>
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => download(`${batch}.csv`, csv)} disabled={!numbered.length}>
          <DownloadSimple size={17} weight="bold" />
          Download CSV
        </Button>
        <Button variant="secondary" onClick={copy} disabled={!numbered.length}>
          {copied ? <Check size={16} weight="bold" /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy rows"}
        </Button>
      </div>
    </Card>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="seam rounded-[--radius-field] bg-sand-200/60 px-4 py-2.5">
      <p className="text-[11px] uppercase tracking-[0.14em] text-ink-400">{label}</p>
      <p className="tabular font-mono text-lg font-bold text-ink-900">{value}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Ledger                                                              */
/* ------------------------------------------------------------------ */

function LedgerPanel({
  entries,
  rows,
  onDone,
}: {
  entries: LedgerEntry[];
  rows: GroupSpend[];
  onDone: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const undoable = entries.filter((e) => e.group_id && e.old_balance !== null);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allPicked = undoable.length > 0 && undoable.every((e) => picked.has(e.id));

  const undo = async () => {
    setError(null);
    // entries arrive newest first. Per team: restore the OLDEST picked entry's old balance,
    // but only if the team's balance still equals the NEWEST picked entry's new balance.
    const byGroup = new Map<string, LedgerEntry[]>();
    for (const e of undoable.filter((e) => picked.has(e.id)))
      byGroup.set(e.group_id!, [...(byGroup.get(e.group_id!) ?? []), e]);
    if (byGroup.size === 0) return;
    if (!window.confirm(`Undo ${picked.size} change${picked.size === 1 ? "" : "s"} on ${byGroup.size} team${byGroup.size === 1 ? "" : "s"}?`))
      return;
    setBusy(true);
    const skipped: string[] = [];
    const supabase = createClient();
    for (const [gid, list] of byGroup) {
      const newest = list[0];
      const oldest = list[list.length - 1];
      const current = rows.find((r) => r.group_id === gid)?.points_balance;
      if (current === undefined || Number(current) !== Number(newest.new_balance)) {
        skipped.push(newest.group_name);
        continue;
      }
      const { data, error } = await supabase
        .from("order_groups")
        .update({ points_balance: Number(oldest.old_balance) })
        .eq("id", gid)
        .select("id");
      if (error) {
        setError(error.message);
        break;
      }
      if (!data || data.length === 0) {
        setError("The database rejected the save. Check your admin role.");
        break;
      }
    }
    if (skipped.length)
      setError(
        `Skipped ${skipped.join(", ")}: balance has changed since, so undoing would overwrite newer changes. Undo the later changes too.`,
      );
    setBusy(false);
    setPicked(new Set());
    onDone();
  };

  const clearAll = async () => {
    if (!window.confirm("Clear the ENTIRE points ledger? Balances stay as they are, but the history is gone and cannot be undone."))
      return;
    setBusy(true);
    setError(null);
    const { data, error } = await createClient()
      .from("order_points_ledger")
      .delete()
      .gte("created_at", "1970-01-01")
      .select("id");
    if (error) setError(error.message);
    else if (!data || data.length === 0)
      setError("Nothing was cleared. Run supabase/migrate_ledger_clear.sql once, and check your admin role.");
    setBusy(false);
    setPicked(new Set());
    onDone();
  };

  return (
    <Card className="space-y-4">
      <SectionTitle
        aside={
          <Button variant="danger" onClick={clearAll} disabled={busy || entries.length === 0}>
            Clear ledger
          </Button>
        }
      >
        Points ledger
      </SectionTitle>
      <p className="max-w-[62ch] text-sm leading-relaxed text-ink-500">
        Every change to a team&apos;s points, whoever made it. If a figure ever looks wrong, this is
        where to find out what moved it. Tick changes to undo them; the team goes back to its
        earlier balance.
      </p>
      <ErrorText>{error}</ErrorText>
      {undoable.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-ink-700">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={() => setPicked(allPicked ? new Set() : new Set(undoable.map((e) => e.id)))}
              className="h-4 w-4 accent-[var(--color-vermillion-500)]"
            />
            Select all
          </label>
          <Button variant="secondary" onClick={undo} disabled={busy || picked.size === 0}>
            Undo selected ({picked.size})
          </Button>
        </div>
      )}

      {entries.length === 0 ? (
        <Empty>Nothing has changed a balance yet.</Empty>
      ) : (
        <ul className="divide-y divide-line-200/60">
          {entries.map((e) => {
            const delta =
              e.new_balance !== null && e.old_balance !== null
                ? Number(e.new_balance) - Number(e.old_balance)
                : null;
            return (
              <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2.5 text-sm">
                <input
                  type="checkbox"
                  aria-label="Select change"
                  disabled={!e.group_id || e.old_balance === null}
                  checked={picked.has(e.id)}
                  onChange={() => toggle(e.id)}
                  className="h-4 w-4 self-center accent-[var(--color-vermillion-500)] disabled:opacity-30"
                />
                <span className="tabular font-mono text-xs text-ink-400">
                  {new Date(e.created_at).toLocaleString()}
                </span>
                <span className="font-medium text-ink-800">{e.group_name}</span>
                <span className="tabular font-mono text-xs text-ink-500">
                  {e.old_balance === null ? "new" : fmtPoints(Number(e.old_balance))} to{" "}
                  {fmtPoints(Number(e.new_balance))}
                </span>
                {delta !== null && delta !== 0 && (
                  <span
                    className={`tabular font-mono text-xs font-bold ${
                      delta > 0 ? "text-jade-600" : "text-bougain-600"
                    }`}
                  >
                    {delta > 0 ? "+" : ""}
                    {fmtPoints(delta)}
                  </span>
                )}
                <span className="ml-auto text-xs text-ink-400">
                  {e.note ?? (e.source === "import" ? "Scoring import" : "Changed by hand")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

const hhmm = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}${p(d.getMinutes())}`;
};

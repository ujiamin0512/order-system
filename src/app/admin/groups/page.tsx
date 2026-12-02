"use client";

import { useCallback, useEffect, useState } from "react";
import { PencilSimple, Trash } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { Group } from "@/lib/types";
import { fmtPoints } from "@/lib/types";
import {
  Button,
  Card,
  Empty,
  ErrorText,
  Field,
  Input,
  MiniButton,
  SectionTitle,
  Shell,
} from "@/components/Shell";
import { AdminSignOut } from "@/components/AdminNav";
import { adminNav } from "@/components/nav";

export default function AdminGroupsPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [prefix, setPrefix] = useState("Team");
  const [count, setCount] = useState(5);
  const [single, setSingle] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("order_groups")
      .select("*")
      .order("team_number", { nullsFirst: false })
      .order("name");
    if (error) setError(error.message);
    else setGroups((data ?? []) as Group[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Bulk create numbers the teams, so a scoring import lines up straight away. */
  const bulkCreate = async () => {
    setBusy(true);
    setError(null);
    const takenNames = new Set(groups.map((g) => g.name));
    const takenNumbers = new Set(groups.map((g) => g.team_number).filter((n) => n !== null));
    const made: { name: string; team_number: number }[] = [];
    let n = 1;
    let guard = 0;
    while (made.length < count && guard++ < 500) {
      const number = n++;
      const name = `${prefix.trim()} ${number}`;
      if (takenNames.has(name) || takenNumbers.has(number)) continue;
      made.push({ name, team_number: number });
    }
    if (made.length) {
      const { error } = await createClient().from("order_groups").insert(made);
      if (error) setError(error.message);
    }
    await load();
    setBusy(false);
  };

  const createOne = async () => {
    if (!single.trim()) return;
    setBusy(true);
    setError(null);
    const { error } = await createClient().from("order_groups").insert({ name: single.trim() });
    if (error) setError(error.message);
    else setSingle("");
    await load();
    setBusy(false);
  };

  const rename = async (g: Group) => {
    const name = window.prompt("New name", g.name)?.trim();
    if (!name || name === g.name) return;
    const { error } = await createClient().from("order_groups").update({ name }).eq("id", g.id);
    if (error) setError(error.message);
    load();
  };

  const setNumber = async (g: Group, raw: string) => {
    const trimmed = raw.trim();
    const next = trimmed === "" ? null : Number(trimmed);
    if (next !== null && (!Number.isInteger(next) || next < 1)) {
      return setError("A team number must be a whole number of 1 or more.");
    }
    if (next === g.team_number) return;
    setError(null);
    const { error } = await createClient()
      .from("order_groups")
      .update({ team_number: next })
      .eq("id", g.id);
    if (error)
      setError(
        error.message.includes("team_number")
          ? `Team number ${next} is already taken by another team.`
          : error.message,
      );
    load();
  };

  const resetTeams = async () => {
    if (
      !window.confirm(
        `Delete ALL ${groups.length} teams with their points and orders? This cannot be undone.`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const { error } = await createClient()
      .from("order_groups")
      .delete()
      .gte("created_at", "1970-01-01");
    if (error) setError(error.message);
    await load();
    setBusy(false);
  };

  const remove = async (g: Group) => {
    if (!window.confirm(`Delete "${g.name}"? All of its orders go with it.`)) return;
    const { error } = await createClient().from("order_groups").delete().eq("id", g.id);
    if (error) setError(error.message);
    load();
  };

  return (
    <Shell title="Groups" nav={adminNav} right={<AdminSignOut />} wide>
      <ErrorText>{error}</ErrorText>

      <div className="grid gap-6 lg:grid-cols-[340px_1fr] lg:items-start">
        <div className="space-y-4">
          <Card className="space-y-4">
            <SectionTitle>Bulk create</SectionTitle>
            <Field label="Name prefix">
              <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </Field>
            <Field
              label="How many"
              hint={`Creates ${prefix.trim()} 1 to ${prefix.trim()} ${count}, numbered to match, skipping any that already exist.`}
            >
              <Input
                type="number"
                min={1}
                max={100}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value))))}
              />
            </Field>
            <Button className="w-full" onClick={bulkCreate} disabled={busy || !prefix.trim()}>
              Create {count} teams
            </Button>
          </Card>

          <Card className="space-y-4">
            <SectionTitle>Add one</SectionTitle>
            <Field label="Team name" hint="Give it a number below once it is created.">
              <Input
                placeholder="e.g. Hang Tuah"
                value={single}
                onChange={(e) => setSingle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createOne()}
              />
            </Field>
            <Button variant="secondary" className="w-full" onClick={createOne} disabled={busy}>
              Add team
            </Button>
          </Card>

          <Card className="space-y-3">
            <SectionTitle>Reset</SectionTitle>
            <p className="text-sm leading-relaxed text-ink-500">
              Deletes every team together with its points and orders. Start fresh with Bulk create.
            </p>
            <Button
              variant="danger"
              className="w-full"
              onClick={resetTeams}
              disabled={busy || groups.length === 0}
            >
              Delete all teams
            </Button>
          </Card>
        </div>

        <Card>
          <SectionTitle
            aside={
              <span className="tabular font-mono text-xs text-ink-400">
                {groups.length} team{groups.length === 1 ? "" : "s"}
              </span>
            }
          >
            Teams
          </SectionTitle>

          {groups.length === 0 ? (
            <Empty>No teams yet.</Empty>
          ) : (
            <ul className="divide-y divide-line-200/60">
              {groups.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Input
                    type="number"
                    min={1}
                    aria-label={`Team number for ${g.name}`}
                    defaultValue={g.team_number ?? ""}
                    placeholder="No."
                    onBlur={(e) => setNumber(g, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                    className="tabular w-20 shrink-0 text-center font-mono"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-ink-800">
                    {g.name}
                  </span>
                  <span className="tabular shrink-0 font-mono text-sm text-saffron-600">
                    {fmtPoints(Number(g.points_balance))} pts
                  </span>
                  <div className="flex shrink-0 gap-2">
                    <MiniButton onClick={() => rename(g)}>
                      <PencilSimple size={14} />
                      Rename
                    </MiniButton>
                    <MiniButton
                      onClick={() => remove(g)}
                      className="hover:!bg-bougain-50 hover:!text-bougain-600"
                    >
                      <Trash size={14} />
                      Delete
                    </MiniButton>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <p className="mt-4 text-xs text-ink-400">
            Team numbers are how the scoring system addresses a team. A team without one is left
            out of the spend export.
          </p>
        </Card>
      </div>
    </Shell>
  );
}

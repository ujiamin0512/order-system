"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Lock } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import { useCart } from "@/store/cart";
import type { EventSettings, Group } from "@/lib/types";
import { Button, Card, ErrorText, Field, Select, Skeleton } from "@/components/Shell";

export default function EntryPage() {
  const router = useRouter();
  const setGroup = useCart((s) => s.setGroup);
  const [groups, setGroups] = useState<Group[]>([]);
  const [settings, setSettings] = useState<EventSettings | null>(null);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    Promise.all([
      supabase
        .from("order_groups")
        .select("*")
        .order("team_number", { nullsFirst: false })
        .order("name"),
      supabase.from("order_settings").select("*").maybeSingle(),
    ]).then(([g, s]) => {
      if (g.error) setError(g.error.message);
      else setGroups((g.data ?? []) as Group[]);
      if (!s.error) setSettings((s.data as EventSettings | null) ?? null);
      setLoading(false);
    });
  }, []);

  const enter = () => {
    const g = groups.find((g) => g.id === selected);
    if (!g) return;
    setGroup(g.id, g.name);
    router.push("/market");
  };

  const closed = settings ? !settings.market_open : false;

  return (
    <div className="flex min-h-dvh flex-col">
      {/* A band of Melaka, no wordmark and no event title: this is the market. */}
      <div className="relative h-40 w-full shrink-0 overflow-hidden sm:h-52 lg:h-64">
        <Image
          src="/melaka-street.webp"
          alt="A Melaka street scene at sunset, in front of the Stadthuys"
          fill
          priority
          sizes="100vw"
          className="object-cover object-[50%_22%]"
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-sand-100 to-transparent"
        />
      </div>

      <div className="flex flex-1 items-start justify-center px-4 pb-12 pt-6 sm:px-8">
        <div className="w-full max-w-md">
          <header className="mb-7 text-center">
            <h1 className="font-display text-[clamp(2.5rem,10vw,3.5rem)] font-extrabold leading-[1.05] text-ink-900">
              Craft Market
            </h1>
            <p className="mx-auto mt-3 max-w-[34ch] text-sm leading-relaxed text-ink-500">
              Pick your team, spend the points you earned on the hunt.
            </p>
          </header>

          <Card className="space-y-5">
            {closed && (
              <p className="seam flex items-start gap-2.5 rounded-[--radius-field] bg-saffron-50 px-4 py-3 text-sm text-saffron-600">
                <Lock size={18} weight="bold" className="mt-0.5 shrink-0" />
                {settings?.closed_message || "The market is closed."}
              </p>
            )}

            <Field label="Your team">
              {loading ? (
                <Skeleton className="h-[46px] w-full" />
              ) : (
                <Select
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                  disabled={closed}
                >
                  <option value="">Choose a team</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.team_number !== null ? `${g.team_number}. ${g.name}` : g.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>

            {!loading && groups.length === 0 && !error && (
              <p className="text-sm text-ink-500">
                No teams yet. An admin needs to import them from the scoring system first.
              </p>
            )}

            <ErrorText>{error}</ErrorText>

            <Button className="group w-full" onClick={enter} disabled={!selected || closed}>
              Enter market
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-black/15 transition-transform duration-500 ease-settle group-hover:translate-x-0.5">
                <ArrowRight size={15} weight="bold" />
              </span>
            </Button>
          </Card>

          <div className="mt-7 flex justify-center gap-6 text-xs text-ink-400">
            <Link href="/seller" className="transition-colors hover:text-vermillion-600">
              Seller desk
            </Link>
            <Link href="/admin" className="transition-colors hover:text-vermillion-600">
              Admin
            </Link>
            <Link href="/board" className="transition-colors hover:text-vermillion-600">
              Board
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useCart } from "@/store/cart";
import type { Availability, EventSettings, GroupSpend, Product } from "@/lib/types";

/**
 * Loads products, this group's availability, its points standing and the
 * market switch. Redirects to / if no group has been chosen.
 */
export function useMarket() {
  const router = useRouter();
  const groupId = useCart((s) => s.groupId);
  const [hydrated, setHydrated] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [availability, setAvailability] = useState<Record<string, Availability>>({});
  const [standing, setStanding] = useState<GroupSpend | null>(null);
  const [settings, setSettings] = useState<EventSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // zustand persist rehydrates after first render
  useEffect(() => {
    const unsub = useCart.persist.onFinishHydration(() => setHydrated(true));
    if (useCart.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);

  const refresh = useCallback(async () => {
    if (!groupId) return;
    const supabase = createClient();
    const [p, a, s, cfg] = await Promise.all([
      supabase.from("order_products").select("*").order("points").order("name"),
      supabase.rpc("get_availability", { p_group_id: groupId }),
      supabase.from("order_group_spend").select("*").eq("group_id", groupId).maybeSingle(),
      supabase.from("order_settings").select("*").maybeSingle(),
    ]);
    if (p.error) setError(p.error.message);
    else if (a.error) setError(a.error.message);
    else {
      setError(null);
      setProducts(p.data ?? []);
      const map: Record<string, Availability> = {};
      for (const row of (a.data ?? []) as Availability[]) map[row.product_id] = row;
      setAvailability(map);
    }
    if (!s.error) setStanding((s.data as GroupSpend | null) ?? null);
    if (!cfg.error) setSettings((cfg.data as EventSettings | null) ?? null);
    setLoading(false);
  }, [groupId]);

  useEffect(() => {
    if (!hydrated) return;
    if (!groupId) {
      router.replace("/");
      return;
    }
    refresh();
  }, [hydrated, groupId, refresh, router]);

  const remaining = standing ? Number(standing.points_remaining) : null;

  return {
    products,
    availability,
    standing,
    remaining,
    settings,
    marketOpen: settings?.market_open ?? true,
    loading: loading || !hydrated,
    error,
    refresh,
  };
}

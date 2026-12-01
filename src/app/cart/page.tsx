"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle, Minus, Plus, Trash, Warning } from "@phosphor-icons/react";
import { useMarket } from "@/lib/useMarket";
import { createClient } from "@/lib/supabase/client";
import { cartTotal, useCart, validateQuantity } from "@/store/cart";
import { fmtPoints, orderCode } from "@/lib/types";
import { Button, Card, Empty, ErrorText, Shell } from "@/components/Shell";
import { BuyerHeaderRight } from "@/components/BuyerHeader";
import { buyerNav } from "@/components/nav";
import { ProductImage } from "@/components/ProductImage";

export default function CartPage() {
  const { availability, remaining, marketOpen, settings, loading, error, refresh } = useMarket();
  const { groupId, groupName, lines, setQuantity, remove, clear } = useCart();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ code: number | null; total: number } | null>(null);
  /** Guards against a second tap landing before React re-renders the disabled button. */
  const inFlight = useRef(false);

  const total = cartTotal(lines);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const overspend = remaining !== null && total > remaining;

  const problems = lines
    .map((l) => validateQuantity(l.product, l.quantity, availability[l.product.id]))
    .filter((m): m is string => !!m);

  const checkout = async () => {
    if (!groupId || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);

    const supabase = createClient();
    const { data, error } = await supabase.rpc("place_order", {
      p_group_id: groupId,
      p_items: lines.map((l) => ({ product_id: l.product.id, quantity: l.quantity })),
    });

    if (error) {
      setSubmitError(error.message);
      setSubmitting(false);
      inFlight.current = false;
      refresh(); // limits and balances may have moved since the cart was built
      return;
    }

    const { data: order } = await supabase
      .from("order_orders")
      .select("code,total_points")
      .eq("id", data as string)
      .maybeSingle();

    setPlaced({ code: order?.code ?? null, total: order?.total_points ?? total });
    clear();
    setSubmitting(false);
    inFlight.current = false;
    refresh();
  };

  if (placed) {
    return (
      <Shell title="Cart" nav={buyerNav(0)} right={<BuyerHeaderRight remaining={remaining} />}>
        <Card className="mx-auto max-w-md space-y-5 text-center">
          <CheckCircle size={44} weight="fill" className="mx-auto text-jade-500" />
          <div>
            <h2 className="font-display text-2xl font-bold text-ink-900">Order placed</h2>
            <p className="mx-auto mt-2 max-w-[34ch] text-sm leading-relaxed text-ink-500">
              {groupName}, show this number at the collection desk.
            </p>
          </div>
          <div className="seam rounded-[--radius-card] bg-sand-200 py-5">
            <p className="tabular font-mono text-[clamp(2.5rem,13vw,3.5rem)] font-bold leading-none text-saffron-600">
              {orderCode(placed.code)}
            </p>
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-ink-400">
              {fmtPoints(placed.total)} points spent
            </p>
          </div>
          <Link href="/market" className="block">
            <Button className="w-full">Back to market</Button>
          </Link>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell title="Cart" nav={buyerNav(count)} right={<BuyerHeaderRight remaining={remaining} />}>
      <ErrorText>{error}</ErrorText>

      {lines.length === 0 ? (
        <div className="mx-auto max-w-md space-y-4">
          <Empty>Nothing in your cart yet.</Empty>
          <Link href="/market" className="block">
            <Button variant="secondary" className="w-full">
              Browse the market
            </Button>
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px] lg:items-start">
          <ul className="space-y-3">
            {lines
              .slice()
              .sort((a, b) => a.product.name.localeCompare(b.product.name))
              .map((l) => {
                const err = validateQuantity(l.product, l.quantity, availability[l.product.id]);
                return (
                  <Card as="li" key={l.product.id} className="space-y-3 p-4">
                    <div className="flex items-center gap-3">
                      <ProductImage
                        src={l.product.image_url}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-[--radius-field]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink-900">{l.product.name}</p>
                        <p className="tabular font-mono text-xs text-ink-400">
                          {l.product.points} pts each
                        </p>
                      </div>
                      <span className="tabular shrink-0 font-mono text-base font-bold text-saffron-600">
                        {fmtPoints(l.product.points * l.quantity)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="seam flex items-center rounded-full bg-sand-200">
                        <Step
                          label={`Remove one ${l.product.name}`}
                          onClick={() => setQuantity(l.product, l.quantity - 1)}
                        >
                          <Minus size={15} weight="bold" />
                        </Step>
                        <span className="tabular w-8 text-center font-mono text-sm font-bold text-ink-900">
                          {l.quantity}
                        </span>
                        <Step
                          label={`Add one ${l.product.name}`}
                          onClick={() => {
                            const next = l.quantity + 1;
                            if (!validateQuantity(l.product, next, availability[l.product.id]))
                              setQuantity(l.product, next);
                          }}
                        >
                          <Plus size={15} weight="bold" />
                        </Step>
                      </div>
                      <button
                        onClick={() => remove(l.product.id)}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-400 transition-colors duration-300 ease-settle hover:bg-sand-200 hover:text-bougain-600"
                      >
                        <Trash size={15} />
                        Remove
                      </button>
                    </div>

                    {err ? <p className="text-xs text-bougain-600">{err}</p> : null}
                  </Card>
                );
              })}
          </ul>

          {/* Laptop: a column beside the list. Phone: a bar pinned above the tabs. */}
          <Card className="hidden h-fit space-y-4 lg:block lg:sticky lg:top-24">
            <Summary
              groupName={groupName}
              total={total}
              remaining={remaining}
              overspend={overspend}
            />
            <ErrorText>{submitError}</ErrorText>
            {problems.length > 0 && (
              <p className="text-xs text-bougain-600">Fix the items above before checking out.</p>
            )}
            <Button
              className="w-full"
              onClick={checkout}
              disabled={submitting || loading || problems.length > 0 || overspend || !marketOpen}
            >
              {submitting ? "Placing order" : !marketOpen ? "Market closed" : "Checkout"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={clear}>
              Clear cart
            </Button>
          </Card>

          <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 border-t border-line-200/70 bg-sand-100/95 px-4 py-3 backdrop-blur-xl lg:hidden">
            <div className="mx-auto max-w-lg space-y-2">
              {submitError ? <p className="text-xs text-bougain-600">{submitError}</p> : null}
              <div className="flex items-center justify-between gap-3">
                <div className="leading-tight">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-ink-400">Total</p>
                  <p
                    className={`tabular font-mono text-xl font-bold ${
                      overspend ? "text-bougain-600" : "text-ink-900"
                    }`}
                  >
                    {fmtPoints(total)} pts
                  </p>
                </div>
                <Button
                  className="flex-1"
                  onClick={checkout}
                  disabled={
                    submitting || loading || problems.length > 0 || overspend || !marketOpen
                  }
                >
                  {submitting ? "Placing" : !marketOpen ? "Closed" : "Checkout"}
                </Button>
              </div>
              {overspend && (
                <p className="flex items-center gap-1.5 text-xs text-bougain-600">
                  <Warning size={14} weight="bold" />
                  Over by {fmtPoints(total - (remaining ?? 0))} pts
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {!marketOpen && lines.length > 0 && (
        <p className="mt-5 text-center text-xs text-saffron-600 lg:text-left">
          {settings?.closed_message || "The market is closed."}
        </p>
      )}
    </Shell>
  );
}

function Summary({
  groupName,
  total,
  remaining,
  overspend,
}: {
  groupName: string | null;
  total: number;
  remaining: number | null;
  overspend: boolean;
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-400">{groupName}</p>
      <Row label="Cart total" value={`${fmtPoints(total)} pts`} strong />
      <Row
        label="Points you have"
        value={remaining === null ? "-" : `${fmtPoints(remaining)} pts`}
      />
      <div className="h-px bg-line-200" />
      <Row
        label="Left after this"
        value={remaining === null ? "-" : `${fmtPoints(remaining - total)} pts`}
        tone={overspend ? "bad" : "good"}
        strong
      />
      {overspend && (
        <p className="flex items-start gap-1.5 text-xs text-bougain-600">
          <Warning size={14} weight="bold" className="mt-0.5 shrink-0" />
          This cart costs more than your team has left. Remove something to check out.
        </p>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  tone = "plain",
  strong,
}: {
  label: string;
  value: string;
  tone?: "plain" | "good" | "bad";
  strong?: boolean;
}) {
  const colour =
    tone === "good" ? "text-jade-600" : tone === "bad" ? "text-bougain-600" : "text-ink-900";
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-sm text-ink-500">{label}</span>
      <span
        className={`tabular font-mono ${strong ? "text-lg font-bold" : "text-sm"} ${colour}`}
      >
        {value}
      </span>
    </div>
  );
}

function Step({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink-700 transition-all duration-300 ease-settle hover:bg-line-200 hover:text-ink-900 active:scale-95"
    >
      {children}
    </button>
  );
}

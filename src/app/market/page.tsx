"use client";

import { useState } from "react";
import { Lock, Minus, Plus, Timer } from "@phosphor-icons/react";
import { useMarket } from "@/lib/useMarket";
import { cartQty, cartTotal, useCart, validateQuantity } from "@/store/cart";
import { fmtPoints, type Product } from "@/lib/types";
import { Badge, Button, Card, Empty, ErrorText, Shell, Skeleton } from "@/components/Shell";
import { BuyerHeaderRight } from "@/components/BuyerHeader";
import { buyerNav } from "@/components/nav";
import { ProductImage } from "@/components/ProductImage";

export default function MarketPage() {
  const { products, availability, remaining, settings, marketOpen, loading, error } = useMarket();
  const { lines, setQuantity } = useCart();
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});

  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const inCart = cartTotal(lines);
  /** Points still free to spend once what is already in the cart is set aside. */
  const spendable = remaining === null ? null : remaining - inCart;

  const change = (product: Product, delta: number) => {
    const next = cartQty(lines, product.id) + delta;
    let err = validateQuantity(product, next, availability[product.id]);
    if (!err && delta > 0 && spendable !== null && product.points > spendable) {
      err = `Not enough points left for ${product.name}`;
    }
    setItemErrors((e) => ({ ...e, [product.id]: err ?? "" }));
    if (err) return;
    setQuantity(product, next);
  };

  return (
    <Shell
      title="Market"
      nav={buyerNav(count)}
      right={<BuyerHeaderRight remaining={remaining} />}
    >
      <ErrorText>{error}</ErrorText>

      {!marketOpen && (
        <p className="seam mb-5 flex items-start gap-2.5 rounded-[--radius-card] bg-saffron-50 px-4 py-3 text-sm text-saffron-600">
          <Lock size={18} weight="bold" className="mt-0.5 shrink-0" />
          {settings?.closed_message || "The market is closed. You can look, but not order."}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="flex flex-col gap-3 p-3 sm:p-4">
              <Skeleton className="aspect-square w-full sm:aspect-[4/3]" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-9 w-full rounded-full" />
            </Card>
          ))}
        </div>
      ) : products.length === 0 ? (
        <Empty>No supplies on the table yet.</Empty>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((p) => {
            const avail = availability[p.id];
            const qty = cartQty(lines, p.id);
            const globalLeft = avail?.global_remaining;
            const groupLeft = avail?.group_remaining;
            const soldOut = globalLeft !== null && globalLeft !== undefined && globalLeft <= 0;
            const groupMaxed = groupLeft !== null && groupLeft !== undefined && groupLeft <= 0;
            const tooDear = spendable !== null && qty === 0 && p.points > spendable;
            const blocked = soldOut || groupMaxed || !marketOpen || tooDear;

            return (
              <Card key={p.id} className="flex flex-col gap-2.5 p-3 sm:p-4">
                <ProductImage
                  src={p.image_url}
                  alt={p.name}
                  className="aspect-square w-full rounded-[--radius-field] sm:aspect-[4/3]"
                />

                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="min-w-0 text-sm font-semibold leading-tight text-ink-900 sm:text-base">
                    {p.name}
                  </h3>
                  <p className="tabular shrink-0 font-mono text-sm font-bold text-saffron-600">
                    {p.points}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1">
                  {p.is_rental && (
                    <Badge tone="rental">
                      <Timer size={12} weight="bold" />
                      {p.rental_minutes} min
                    </Badge>
                  )}
                  {p.max_per_group !== null && <Badge>Max {p.max_per_group} per team</Badge>}
                  {p.global_inventory !== null && (
                    <Badge tone={soldOut ? "bad" : "neutral"}>
                      {soldOut ? "Out of stock" : `${globalLeft ?? p.global_inventory} left`}
                    </Badge>
                  )}
                  {groupMaxed && !soldOut && <Badge tone="bad">Team limit reached</Badge>}
                  {tooDear && !soldOut && !groupMaxed && <Badge tone="bad">Not enough points</Badge>}
                </div>

                <div className="mt-auto pt-1">
                  {qty === 0 ? (
                    <Button className="w-full" onClick={() => change(p, 1)} disabled={blocked}>
                      Add
                    </Button>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="seam flex items-center rounded-full bg-sand-200">
                        <StepButton label={`Remove one ${p.name}`} onClick={() => change(p, -1)}>
                          <Minus size={15} weight="bold" />
                        </StepButton>
                        <span className="tabular w-7 text-center font-mono text-sm font-bold text-ink-900">
                          {qty}
                        </span>
                        <StepButton
                          label={`Add one ${p.name}`}
                          onClick={() => change(p, 1)}
                          disabled={soldOut || groupMaxed || !marketOpen}
                        >
                          <Plus size={15} weight="bold" />
                        </StepButton>
                      </div>
                      <span className="tabular font-mono text-xs text-ink-500">
                        {fmtPoints(qty * p.points)} pts
                      </span>
                    </div>
                  )}
                </div>

                {itemErrors[p.id] ? (
                  <p className="text-xs text-bougain-600">{itemErrors[p.id]}</p>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

function StepButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink-700 transition-all duration-300 ease-settle hover:bg-line-200 hover:text-ink-900 active:scale-95 disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Timer } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import type { Order, OrderItem, OrderStatus, Product } from "@/lib/types";
import { ORDER_STATUSES, fmtPoints, orderCode } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  MiniButton,
  Shell,
  Skeleton,
  statusTone,
} from "@/components/Shell";
import { ProductImage } from "@/components/ProductImage";

type ItemRow = OrderItem & {
  order_products: Pick<Product, "name" | "is_rental" | "rental_minutes" | "image_url"> | null;
};

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<
    (Order & { order_groups: { name: string; team_number: number | null } | null }) | null
  >(null);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const [o, i] = await Promise.all([
      supabase
        .from("order_orders")
        .select("*, order_groups(name, team_number)")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("order_order_items")
        .select("*, order_products(name, is_rental, rental_minutes, image_url)")
        .eq("order_id", id),
    ]);
    if (o.error) return setError(o.error.message);
    if (i.error) return setError(i.error.message);
    if (!o.data) return setGone(true);
    setOrder(o.data);
    setItems(i.data ?? []);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (status: OrderStatus) => {
    const { error } = await createClient().from("order_orders").update({ status }).eq("id", id);
    if (error) setError(error.message);
    else load();
  };

  /** Lowers a line and returns both the points and the stock. */
  const refund = async (item: ItemRow, nextQuantity: number) => {
    const name = item.order_products?.name ?? "this item";
    const back = (item.quantity - nextQuantity) * item.point_price;
    const what =
      nextQuantity === 0
        ? `Remove all ${item.quantity} ${name}`
        : `Lower ${name} to ${nextQuantity}`;
    if (!window.confirm(`${what}? ${fmtPoints(back)} points go back to the team.`)) return;

    setBusyItem(item.id);
    setError(null);
    const { error } = await createClient().rpc("refund_item", {
      p_item_id: item.id,
      p_new_quantity: nextQuantity,
    });
    setBusyItem(null);
    if (error) setError(error.message);
    else load();
  };

  const back = (
    <Link
      href="/seller"
      className="flex min-h-[44px] items-center gap-1.5 text-sm text-ink-500 transition-colors hover:text-ink-900"
    >
      <ArrowLeft size={16} />
      All orders
    </Link>
  );

  if (gone) {
    return (
      <Shell title="Order" right={back}>
        <Card className="mx-auto max-w-md space-y-4 text-center">
          <p className="text-ink-700">This order no longer exists.</p>
          <p className="text-sm text-ink-400">
            Every line was refunded, or the order was deleted. The points are back with the team.
          </p>
          <Link href="/seller" className="block">
            <Button className="w-full">Back to the desk</Button>
          </Link>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell title="Order" right={back}>
      <ErrorText>{error}</ErrorText>

      {!order ? (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_300px] lg:items-start">
          <Card className="space-y-3">
            <h2 className="font-display text-lg font-bold text-ink-900">Items</h2>

            <ul className="divide-y divide-line-200/60">
              {items.map((it) => (
                <li key={it.id} className="flex flex-wrap items-center gap-3 py-3">
                  <ProductImage
                    src={it.order_products?.image_url}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-[--radius-field]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink-900">
                      {it.order_products?.name ?? "Unknown item"}
                    </p>
                    <p className="tabular font-mono text-xs text-ink-400">
                      {it.quantity} x {it.point_price} pts
                    </p>
                  </div>
                  {it.order_products?.is_rental && (
                    <Badge tone="rental">
                      <Timer size={12} weight="bold" />
                      {it.order_products.rental_minutes} min
                    </Badge>
                  )}
                  <span className="tabular w-16 text-right font-mono font-bold text-saffron-600">
                    {fmtPoints(it.quantity * it.point_price)}
                  </span>
                  <div className="flex w-full justify-end gap-2 sm:w-auto">
                    <MiniButton
                      disabled={busyItem === it.id}
                      onClick={() => refund(it, it.quantity - 1)}
                    >
                      Refund 1
                    </MiniButton>
                    <MiniButton disabled={busyItem === it.id} onClick={() => refund(it, 0)}>
                      Refund all
                    </MiniButton>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex items-baseline justify-between border-t border-line-300 pt-3">
              <span className="font-semibold text-ink-800">Total</span>
              <span className="tabular font-mono text-xl font-bold text-ink-900">
                {fmtPoints(order.total_points)} pts
              </span>
            </div>
          </Card>

          <Card className="h-fit space-y-4 lg:sticky lg:top-24">
            <div>
              <p className="tabular font-mono text-[clamp(2rem,8vw,2.75rem)] font-bold leading-none text-saffron-600">
                {orderCode(order.code)}
              </p>
              <p className="mt-2 font-semibold text-ink-900">
                {order.order_groups?.team_number != null && (
                  <span className="tabular mr-1.5 font-mono text-saffron-400">
                    {order.order_groups.team_number}
                  </span>
                )}
                {order.order_groups?.name ?? "Unknown team"}
              </p>
              <p className="tabular mt-0.5 font-mono text-xs text-ink-400">
                {new Date(order.created_at).toLocaleString()}
              </p>
            </div>

            <Badge tone={statusTone(order.status)}>{cap(order.status)}</Badge>

            <div className="flex flex-col gap-2">
              {ORDER_STATUSES.map((s) => (
                <Button
                  key={s}
                  variant={s === order.status ? "primary" : "secondary"}
                  disabled={s === order.status}
                  onClick={() => setStatus(s)}
                >
                  Mark {cap(s)}
                </Button>
              ))}
            </div>
          </Card>
        </div>
      )}
    </Shell>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

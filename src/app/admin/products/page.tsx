"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Product } from "@/lib/types";
import { Plus, Trash } from "@phosphor-icons/react";
import {
  Badge,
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
import { ProductImage } from "@/components/ProductImage";
import { AdminSignOut } from "@/components/AdminNav";
import { adminNav } from "@/components/nav";

type Form = {
  name: string;
  points: string;
  is_rental: boolean;
  rental_minutes: string;
  max_per_group: string;
  global_inventory: string;
  image_url: string | null;
};

const emptyForm: Form = {
  name: "",
  points: "5",
  is_rental: false,
  rental_minutes: "5",
  max_per_group: "",
  global_inventory: "",
  image_url: null,
};

const toForm = (p: Product): Form => ({
  name: p.name,
  points: String(p.points),
  is_rental: p.is_rental,
  rental_minutes: String(p.rental_minutes),
  max_per_group: p.max_per_group === null ? "" : String(p.max_per_group),
  global_inventory:
    p.global_inventory === null ? "" : String(p.global_inventory),
  image_url: p.image_url,
});

const fromForm = (f: Form) => ({
  name: f.name.trim(),
  points: Number(f.points),
  is_rental: f.is_rental,
  rental_minutes: Number(f.rental_minutes),
  max_per_group: f.max_per_group === "" ? null : Number(f.max_per_group),
  global_inventory:
    f.global_inventory === "" ? null : Number(f.global_inventory),
  image_url: f.image_url,
});

/** Downscale an image in the browser and return it as a JPEG data URL (stored directly in the DB). */
async function resizeToDataUrl(file: File, maxSize: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [adjDir, setAdjDir] = useState<"up" | "down">("up");
  const [adjPct, setAdjPct] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("order_products")
      .select("*")
      .order("points")
      .order("name");
    if (error) setError(error.message);
    else setProducts(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = (p: Product | null) => {
    setEditing(p ? p.id : "new");
    setForm(p ? toForm(p) : emptyForm);
    setFile(null);
    setError(null);
  };

  const save = async () => {
    const values = fromForm(form);
    if (!values.name) return setError("Name is required");
    if (!Number.isInteger(values.points) || values.points < 0)
      return setError("Points must be a whole number of 0 or more");
    if (
      values.is_rental &&
      (!Number.isInteger(values.rental_minutes) || values.rental_minutes < 1)
    )
      return setError("Rental minutes must be a whole number of 1 or more");
    if (
      values.max_per_group !== null &&
      (!Number.isInteger(values.max_per_group) || values.max_per_group < 1)
    )
      return setError("Max per team must be a whole number of 1 or more, or blank");
    if (
      values.global_inventory !== null &&
      (!Number.isInteger(values.global_inventory) ||
        values.global_inventory < 0)
    )
      return setError("Global inventory must be a whole number of 0 or more, or blank");

    setBusy(true);
    setError(null);
    const supabase = createClient();
    if (file) {
      try {
        values.image_url = await resizeToDataUrl(file, 800);
      } catch (e) {
        setBusy(false);
        return setError(
          `Could not read image: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    const { error } =
      editing === "new"
        ? await supabase.from("order_products").insert(values)
        : await supabase
            .from("order_products")
            .update(values)
            .eq("id", editing!);
    setBusy(false);
    if (error) return setError(error.message);
    setEditing(null);
    load();
  };

  const applyAdjust = async () => {
    const pct = Number(adjPct);
    if (!/^\d+$/.test(adjPct.trim()) || pct < 1)
      return setError("Percent must be a whole number of 1 or more");
    if (adjDir === "down" && pct > 100) return setError("Cannot deduct more than 100%");
    const factor = adjDir === "up" ? 1 + pct / 100 : 1 - pct / 100;
    if (
      !window.confirm(
        `${adjDir === "up" ? "Add" : "Deduct"} ${pct}% ${adjDir === "up" ? "to" : "from"} the points of all ${products.length} products?`,
      )
    )
      return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const results = await Promise.all(
      products.map((p) =>
        supabase
          .from("order_products")
          .update({ points: Math.max(0, Math.round(p.points * factor)) })
          .eq("id", p.id),
      ),
    );
    setBusy(false);
    const failed = results.find((r) => r.error);
    if (failed?.error) setError(failed.error.message);
    else setAdjPct("");
    load();
  };

  const remove = async (p: Product) => {
    if (!window.confirm(`Delete "${p.name}"?`)) return;
    const { error } = await createClient()
      .from("order_products")
      .delete()
      .eq("id", p.id);
    if (error)
      setError(
        error.code === "23503"
          ? `"${p.name}" has been ordered already, so it cannot be deleted. Set its inventory to 0 to take it off the market instead.`
          : error.message,
      );
    load();
  };

  const field = (k: keyof Form) => ({
    value: form[k] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [k]: e.target.value }),
  });

  return (
    <Shell title="Products" nav={adminNav} right={<AdminSignOut />} wide>
      <ErrorText>{error}</ErrorText>
      <div className="grid gap-6 lg:grid-cols-[340px_1fr] lg:items-start">
        <div className="h-fit space-y-6 lg:sticky lg:top-24">
        <Card className="space-y-4">
          <SectionTitle>
            {editing === "new" ? "New product" : editing ? "Edit product" : "Products"}
          </SectionTitle>
          {editing === null ? (
            <Button className="w-full" onClick={() => startEdit(null)}>
              <Plus size={16} weight="bold" />
              Add product
            </Button>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <ProductImage
                  src={file ? URL.createObjectURL(file) : form.image_url}
                  alt=""
                  className="h-20 w-20 shrink-0 rounded-[--radius-field]"
                />
                <div className="space-y-1 text-sm">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-ink-500 file:mr-2 file:rounded-full file:border-0 file:bg-line-200 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink-800"
                  />
                  {(form.image_url || file) && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setFile(null);
                        setForm({ ...form, image_url: null });
                      }}
                    >
                      Remove picture
                    </Button>
                  )}
                </div>
              </div>
              <Field label="Name">
                <Input {...field("name")} />
              </Field>
              <Field label="Points">
                <Input type="number" min={0} {...field("points")} />
              </Field>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-700">
                <input
                  type="checkbox"
                  checked={form.is_rental}
                  onChange={(e) => setForm({ ...form, is_rental: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-[var(--color-vermillion-500)]"
                />
                <span>Rental item. Its stock returns when the order is marked Completed.</span>
              </label>
              {form.is_rental && (
                <Field label="Rent duration in minutes">
                  <Input type="number" min={1} {...field("rental_minutes")} />
                </Field>
              )}
              <Field label="Max per team" hint="Leave blank for no limit.">
                <Input type="number" min={1} placeholder="No limit" {...field("max_per_group")} />
              </Field>
              <Field label="Global inventory" hint="Leave blank for unlimited.">
                <Input type="number" min={0} placeholder="Unlimited" {...field("global_inventory")} />
              </Field>
              <div className="flex gap-2">
                <Button className="flex-1" onClick={save} disabled={busy}>
                  {busy ? "Saving" : "Save"}
                </Button>
                <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </>
          )}
        </Card>

        <Card className="space-y-3">
          <SectionTitle>Adjust all prices</SectionTitle>
          <p className="text-sm leading-relaxed text-ink-500">
            Raise or lower every product&apos;s points by a percentage of its current price.
            Results are rounded to a whole number.
          </p>
          <div className="flex gap-2">
            <Button
              variant={adjDir === "up" ? "primary" : "secondary"}
              className="flex-1"
              onClick={() => setAdjDir("up")}
            >
              Add %
            </Button>
            <Button
              variant={adjDir === "down" ? "primary" : "secondary"}
              className="flex-1"
              onClick={() => setAdjDir("down")}
            >
              Deduct %
            </Button>
          </div>
          <Field label="Percent (whole number)">
            <Input
              type="number"
              min={1}
              step={1}
              value={adjPct}
              onChange={(e) => setAdjPct(e.target.value)}
            />
          </Field>
          <Button className="w-full" onClick={applyAdjust} disabled={busy || products.length === 0}>
            Apply to {products.length} item{products.length === 1 ? "" : "s"}
          </Button>
        </Card>
        </div>

        <Card>
          <SectionTitle
            aside={
              <span className="tabular font-mono text-xs text-ink-400">
                {products.length} item{products.length === 1 ? "" : "s"}
              </span>
            }
          >
            On the table
          </SectionTitle>

          {products.length === 0 ? (
            <Empty>No products yet.</Empty>
          ) : (
            <ul className="divide-y divide-line-200/60">
              {products.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                  <ProductImage
                    src={p.image_url}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-[--radius-field]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink-900">{p.name}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.is_rental && <Badge tone="rental">Rent {p.rental_minutes} min</Badge>}
                      {p.max_per_group !== null && <Badge>Max {p.max_per_group} per team</Badge>}
                      {p.global_inventory !== null && <Badge>Stock {p.global_inventory}</Badge>}
                      {!p.is_rental && p.max_per_group === null && p.global_inventory === null && (
                        <span className="text-xs text-ink-400">No limit</span>
                      )}
                    </div>
                  </div>
                  <span className="tabular shrink-0 font-mono text-base font-bold text-saffron-600">
                    {p.points}
                  </span>
                  <div className="flex shrink-0 gap-2">
                    <MiniButton onClick={() => startEdit(p)}>Edit</MiniButton>
                    <MiniButton
                      onClick={() => remove(p)}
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
        </Card>
      </div>
    </Shell>
  );
}

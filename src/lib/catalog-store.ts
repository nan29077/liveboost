import { findOffer, plans, type CatalogSetting } from "./catalog";
import { db, nowIso } from "./db";

export function catalogSettings(): CatalogSetting[] {
  return db().prepare("SELECT id,price,enabled FROM catalog_settings").all().map((row) => ({
    id: String(row.id), price: typeof row.price === "number" ? row.price : null, enabled: row.enabled === 1,
  }));
}

export function saveCatalogSetting(input: Record<string, unknown>) {
  if (typeof input.id !== "string" || typeof input.enabled !== "boolean") return false;
  const item = findOffer(input.id) ?? plans.find(({ id }) => id === input.id);
  if (!item) return false;
  const price = input.price;
  if (item.price === null ? price !== null : typeof price !== "number" || !Number.isSafeInteger(price) || price < 1000 || price > 100000000) return false;
  db().prepare(`INSERT INTO catalog_settings (id,enabled,price,updatedAt) VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled, price=excluded.price, updatedAt=excluded.updatedAt`)
    .run(item.id, Number(input.enabled), price as number | null, nowIso());
  return true;
}

import { findOffer, offers, packages, plans, type CatalogSetting, type MediaTerms } from "./catalog";
import { db, nowIso, transaction } from "./db";

const integer = (value: unknown, min: number, max = 100000000): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

export function sellerPrices(id: string): Record<string, number> {
  return Object.fromEntries(db().prepare("SELECT offerId,price FROM seller_offer_prices WHERE sellerId=?").all(id).map((row) => [String(row.offerId), Number(row.price)]));
}

export function catalogSettings(view: "public" | "agency" | "admin" = "public", sellerId?: string): CatalogSetting[] {
  const custom = sellerId ? sellerPrices(sellerId) : {};
  const overrides = new Map(db().prepare("SELECT * FROM catalog_settings").all().map((row) => [row.id, row]));
  const mediaByOffer = new Map(db().prepare("SELECT * FROM media_offer_terms").all().map(({ offerId, updatedAt: _updatedAt, ...terms }) => [offerId, terms as MediaTerms]));
  return [...offers, ...packages, ...plans].map((item) => {
    const override = overrides.get(item.id);
    const media = mediaByOffer.get(item.id);
    const configuredMin = Number(override?.minQuantity ?? 1);
    const configuredMax = Number(override?.maxQuantity ?? 1);
    const minQuantity = Math.max(configuredMin, media?.minQuantity ?? 1);
    const maxQuantity = Math.min(configuredMax, media?.maxQuantity ?? configuredMax);
    return {
      id: item.id, price: custom[item.id] ?? (override ? override.price as number | null : item.price),
      enabled: (override ? override.enabled !== 0 : !("consultation" in item && item.consultation)) && minQuantity <= maxQuantity, minQuantity, maxQuantity,
      ...(view !== "public" ? { agencyPrice: override?.agencyPrice as number | null ?? null } : {}),
      ...(view === "admin" ? { media, configuredMin, configuredMax } : {}),
    };
  });
}

export function saveCatalogSetting(input: Record<string, unknown>) {
  if (typeof input.id !== "string" || typeof input.enabled !== "boolean") return false;
  const offer = findOffer(input.id);
  const item = offer ?? plans.find(({ id }) => id === input.id);
  if (!item) return false;
  const { price } = input;
  if (offer ? price !== null && !integer(price, 1) : !integer(price, 1)) return false;
  const prior = db().prepare("SELECT agencyPrice,minQuantity,maxQuantity FROM catalog_settings WHERE id=?").get(item.id);
  const agencyPrice = Object.hasOwn(input, "agencyPrice") ? input.agencyPrice : prior?.agencyPrice ?? null;
  const min = input.minQuantity ?? prior?.minQuantity ?? 1;
  const max = input.maxQuantity ?? prior?.maxQuantity ?? 1;
  if (!integer(min, 1, 1000000) || !integer(max, min, 1000000) || (agencyPrice !== null && (!integer(agencyPrice, 1) || !integer(price, agencyPrice)))) return false;
  const media = db().prepare("SELECT unitCost,minQuantity,maxQuantity FROM media_offer_terms WHERE offerId=?").get(item.id);
  if (media && (Math.max(min, Number(media.minQuantity)) > Math.min(max, Number(media.maxQuantity)) ||
      (typeof price === "number" && (price < Number(media.unitCost) || (typeof agencyPrice === "number" && agencyPrice < Number(media.unitCost)))))) return false;
  db().prepare(`INSERT INTO catalog_settings (id,enabled,price,updatedAt,agencyPrice,minQuantity,maxQuantity) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,price=excluded.price,updatedAt=excluded.updatedAt,
      agencyPrice=excluded.agencyPrice,minQuantity=excluded.minQuantity,maxQuantity=excluded.maxQuantity`)
    .run(item.id, Number(input.enabled), price as number | null, nowIso(), agencyPrice as number | null, min, max);
  return true;
}

export function saveMediaTerms(offerId: string, terms: unknown) {
  if (!findOffer(offerId)) return false;
  if (terms === null) {
    db().prepare("DELETE FROM media_offer_terms WHERE offerId=?").run(offerId);
    return true;
  }
  if (!terms || typeof terms !== "object") return false;
  const { provider, unitCost, minQuantity, maxQuantity } = terms as Partial<MediaTerms>;
  if ((provider !== "buzzvil" && provider !== "adpopcorn" && provider !== "mock") || !integer(unitCost, 0) ||
      !integer(minQuantity, 1, 1000000) || !integer(maxQuantity, minQuantity, 1000000)) return false;
  db().prepare(`INSERT INTO media_offer_terms VALUES(?,?,?,?,?,?) ON CONFLICT(offerId) DO UPDATE SET
    provider=excluded.provider,unitCost=excluded.unitCost,minQuantity=excluded.minQuantity,maxQuantity=excluded.maxQuantity,updatedAt=excluded.updatedAt`)
    .run(offerId, provider, unitCost, minQuantity, maxQuantity, nowIso());
  return true;
}

export function saveSellerPrice(sellerId: string, offerId: string, price: unknown) {
  if (!findOffer(offerId)) return false;
  const seller = db().prepare("SELECT agencyId FROM sellers WHERE id=? AND role='seller'").get(sellerId);
  if (!seller) return false;
  if (price === null) {
    db().prepare("DELETE FROM seller_offer_prices WHERE sellerId=? AND offerId=?").run(sellerId, offerId);
    return true;
  }
  const rule = catalogSettings("admin").find(({ id }) => id === offerId);
  const floor = Math.max(1, rule?.media?.unitCost ?? 0, seller.agencyId ? rule?.agencyPrice ?? 0 : 0);
  if (!integer(price, floor)) return false;
  db().prepare(`INSERT INTO seller_offer_prices VALUES(?,?,?) ON CONFLICT(sellerId,offerId) DO UPDATE SET price=excluded.price`).run(sellerId, offerId, price);
  return true;
}

export function saveOfferTermsAndPricing(input: Record<string, unknown>) {
  return transaction(() => {
    if (Object.hasOwn(input, "media") && !saveMediaTerms(String(input.id), input.media)) throw new Error("INVALID_CATALOG");
    if (!saveCatalogSetting(input)) throw new Error("INVALID_CATALOG");
  });
}

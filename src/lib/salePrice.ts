// Helpers for product sale-price logic and Mexico City date handling.

const MX_TZ = "America/Mexico_City";

export const isSaleActive = (
  sale_price: number | string | null | undefined,
  sale_starts_at: string | null | undefined,
  sale_ends_at: string | null | undefined,
  now: Date = new Date(),
): boolean => {
  if (sale_price == null || sale_price === "" || Number(sale_price) <= 0) return false;
  if (sale_starts_at && new Date(sale_starts_at) > now) return false;
  if (sale_ends_at && new Date(sale_ends_at) < now) return false;
  return true;
};

export const getEffectivePrice = (product: {
  base_price: number | string;
  sale_price?: number | string | null;
  sale_starts_at?: string | null;
  sale_ends_at?: string | null;
}): number => {
  if (isSaleActive(product.sale_price, product.sale_starts_at, product.sale_ends_at)) {
    return Number(product.sale_price);
  }
  return Number(product.base_price);
};

/** UTC ISO for 00:00:00 CDMX of the given calendar day (uses local Y/M/D). */
export const cdmxStartOfDayISO = (date: Date): string =>
  zonedDateToUTC(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0).toISOString();

/** UTC ISO for 23:59:59 CDMX of the given calendar day. */
export const cdmxEndOfDayISO = (date: Date): string =>
  zonedDateToUTC(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59).toISOString();

/** Format an ISO timestamp as a CDMX-local day label (e.g. "28 abr 2026"). */
export const formatCDMXDay = (iso: string): string =>
  new Intl.DateTimeFormat("es-MX", {
    timeZone: MX_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));

/** Build a Date that the calendar should display as "selected" given a stored UTC ISO. */
export const cdmxDateFromISO = (iso: string | null): Date | undefined => {
  if (!iso) return undefined;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MX_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso)).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== "literal") acc[p.type] = p.value;
    return acc;
  }, {});
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
};

function zonedDateToUTC(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date {
  const guess = Date.UTC(year, month, day, hour, minute, second);
  const offsetMs = getTimeZoneOffsetMs(new Date(guess), MX_TZ);
  return new Date(guess - offsetMs);
}

function getTimeZoneOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== "literal") acc[p.type] = p.value;
    return acc;
  }, {});
  const asUTC = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour === "24" ? "0" : parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUTC - date.getTime();
}

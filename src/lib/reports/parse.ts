/**
 * Reads an ads export table (Meta Ads Manager, Arabic or English) into
 * normalized metric rows. Pure and isomorphic: the browser uses it to preview
 * an upload, and it has no dependencies on the file format, which the caller
 * turns into rows of cells first.
 */

export type Cell = string | number | boolean | Date | null | undefined;

export type MetricRow = {
  period_start: string; // YYYY-MM-DD
  period_end: string;
  campaign: string;
  adset?: string;
  ad?: string;
  result_type?: string;
  spend: number;
  impressions: number;
  reach: number;
  results: number;
  link_clicks: number;
  clicks: number;
  video_views: number;
  extra?: Record<string, number>;
};

export type ParseResult = {
  rows: MetricRow[];
  daily: boolean;
  currency: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  /** Normalized field → the header it was read from. */
  columns: Partial<Record<Field, string>>;
  skipped: number;
  /** The file has no dates; the caller must supply the period. */
  needsPeriod: boolean;
  error?: "no_header" | "no_rows";
};

type Field =
  | "campaign" | "adset" | "ad" | "day" | "starts" | "ends" | "spend" | "impressions" | "reach"
  | "results" | "result_type" | "link_clicks" | "clicks" | "video_views"
  | "leads" | "purchases" | "messages" | "conversions" | "currency";

// Normalized header aliases. Order matters: the first field to claim a column wins,
// and within a field the aliases are tried in order. "prefix" matches the start.
const FIELDS: { field: Field; exact?: string[]; prefix?: string[] }[] = [
  // Names. Meta, Google Ads, TikTok and Snapchat, in English and Arabic.
  { field: "campaign", exact: ["campaign name", "campaign", "اسم الحملة", "الحملة"] },
  { field: "adset", exact: ["ad set name", "ad set", "ad group", "ad group name", "ad squad name", "اسم المجموعة الإعلانية", "اسم مجموعة الإعلانات", "المجموعة الإعلانية", "مجموعة الإعلانات"] },
  { field: "ad", exact: ["ad name", "ad", "اسم الإعلان", "الإعلان"] },
  // Dates
  { field: "day", exact: ["day", "date", "by day", "start time", "start date (in utc)", "date (in utc)", "start date", "اليوم", "التاريخ", "حسب اليوم"] },
  { field: "starts", exact: ["reporting starts", "بداية التقرير", "تاريخ بدء التقرير", "بدء إعداد التقارير", "بدء التقرير"] },
  { field: "ends", exact: ["reporting ends", "نهاية التقرير", "تاريخ انتهاء التقرير", "انتهاء إعداد التقارير", "انتهاء التقرير"] },
  // Money
  { field: "spend", exact: ["cost", "spend", "amount spent", "total cost", "total spent", "billed charges", "التكلفة", "الإنفاق", "التكلفة الإجمالية"], prefix: ["amount spent", "spend (", "cost (", "المبلغ الذي تم إنفاقه", "المبلغ المنفق", "المبلغ المُنفق", "المبلغ الذي تم صرفه", "التكلفة ("] },
  { field: "currency", exact: ["currency code", "currency", "currency (in utc)", "رمز العملة", "العملة"] },
  // Delivery
  { field: "impressions", exact: ["impressions", "impr.", "paid impressions", "مرات الظهور", "الظهور", "مرات الظهور المدفوعة"] },
  { field: "reach", exact: ["reach", "مدى الوصول", "الوصول", "الأشخاص الذين تم الوصول إليهم"] },
  // Results
  { field: "result_type", exact: ["result indicator", "result type", "مؤشر النتائج", "مؤشر النتيجة", "نوع النتيجة", "نوع النتائج"] },
  { field: "results", exact: ["results", "result", "النتائج", "النتيجة"] },
  { field: "conversions", exact: ["conversions", "all conv.", "conversion", "الإحالات الناجحة", "التحويلات", "كل الإحالات الناجحة"] },
  // Clicks
  { field: "link_clicks", exact: ["link clicks", "clicks (destination)", "swipe ups", "clicks to landing page", "url clicks", "landing page clicks", "النقرات على الرابط", "نقرات الرابط", "النقرات على الروابط", "النقرات (الوجهة)"] },
  { field: "clicks", exact: ["clicks (all)", "clicks", "النقرات (الكل)", "النقرات (الكل)", "النقرات (كلها)", "النقرات"] },
  { field: "video_views", exact: ["thruplays", "thruplay", "video views", "views", "عمليات تشغيل thruplay", "مرات تشغيل thruplay", "3-second video plays", "video plays", "مرات تشغيل الفيديو لمدة 3 ثوانٍ", "مرات تشغيل الفيديو", "مشاهدات الفيديو", "المشاهدات"] },
  { field: "leads", exact: ["leads", "العملاء المحتملون", "عملاء محتملون"] },
  { field: "purchases", exact: ["purchases", "عمليات الشراء", "المشتريات"] },
  { field: "messages", prefix: ["messaging conversations started", "محادثات المراسلة التي بدأت", "المحادثات التي بدأت"] },
];

const DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

function westernDigits(s: string) {
  return s.replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d] ?? d).replace(/٫/g, ".").replace(/٬/g, ",");
}

export function normalizeHeader(h: unknown) {
  return westernDigits(String(h ?? ""))
    .replace(/[\u064B-\u0652\u0640\u200e\u200f\ufeff]/g, "") // harakat, tatweel, bidi marks, BOM
    .replace(/[أإآ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const norm = (list?: string[]) => (list ?? []).map(normalizeHeader);
const FIELD_ALIASES = FIELDS.map((f) => ({ field: f.field, exact: norm(f.exact), prefix: norm(f.prefix) }));

function matchHeaders(header: Cell[]) {
  const map: Partial<Record<Field, number>> = {};
  const names = header.map(normalizeHeader);
  for (const f of FIELD_ALIASES) {
    for (const alias of f.exact) {
      const i = names.findIndex((n, idx) => n === alias && !Object.values(map).includes(idx));
      if (i >= 0) { map[f.field] = i; break; }
    }
    if (map[f.field] !== undefined) continue;
    for (const alias of f.prefix) {
      const i = names.findIndex((n, idx) => n.startsWith(alias) && !Object.values(map).includes(idx));
      if (i >= 0) { map[f.field] = i; break; }
    }
  }
  return map;
}

export function parseNumber(v: Cell): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (v == null || typeof v === "boolean" || v instanceof Date) return 0;
  let s = westernDigits(String(v)).replace(/[^\d.,\-]/g, "");
  if (!s || s === "-" ) return 0;
  // "1,234.56" → thousands commas; "1234,56" (one comma, no dot, 1–2 decimals) → decimal comma.
  if (s.includes(",") && !s.includes(".") && /,\d{1,2}$/.test(s) && (s.match(/,/g) ?? []).length === 1) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function parseDate(v: Cell): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return isoDate(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v === "number" && v > 20000 && v < 80000) {
    // Excel serial date (1900 system).
    const d = new Date(Math.round((v - 25569) * 86400000));
    return isoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (typeof v !== "string") return null;
  const s = westernDigits(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    // Ambiguous d/m vs m/d: Meta uses m/d/yyyy in English; prefer it unless impossible.
    const a = +m[1], b = +m[2], y = +m[3];
    return a > 12 ? valid(y, b, a) : valid(y, a, b);
  }
  return null;
}

function valid(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? isoDate(y, m, d) : null;
}

function currencyFrom(header: Cell): string | null {
  const m = String(header ?? "").match(/\(([A-Za-z]{3})\)/);
  return m ? m[1].toUpperCase() : null;
}

const text = (v: Cell) => (v == null ? "" : v instanceof Date ? parseDate(v) ?? "" : String(v).trim());

export function parseTable(table: Cell[][], fallbackPeriod?: { start: string; end: string }): ParseResult {
  const empty: ParseResult = {
    rows: [], daily: false, currency: null, periodStart: null, periodEnd: null, columns: {}, skipped: 0, needsPeriod: false,
  };

  // The header is the first row (of the first 15) that names a spend or impressions column.
  let headerIdx = -1;
  let map: Partial<Record<Field, number>> = {};
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    const m = matchHeaders(table[i] ?? []);
    if (m.spend !== undefined || m.impressions !== undefined) { headerIdx = i; map = m; break; }
  }
  if (headerIdx < 0) return { ...empty, error: "no_header" };

  const header = table[headerIdx];
  const columns = Object.fromEntries(Object.entries(map).map(([f, i]) => [f, String(header[i as number] ?? "")])) as ParseResult["columns"];
  const currency = map.spend !== undefined ? currencyFrom(header[map.spend]) : null;
  const get = (row: Cell[], f: Field) => (map[f] === undefined ? undefined : row[map[f] as number]);

  const rows: MetricRow[] = [];
  let skipped = 0;
  let needsPeriod = false;
  let rowCurrency: string | null = null;
  const hasNames = map.campaign !== undefined || map.adset !== undefined || map.ad !== undefined;

  for (const row of table.slice(headerIdx + 1)) {
    if (!row || row.every((c) => c == null || String(c).trim() === "")) continue;
    const campaign = text(get(row, "campaign"));
    const adset = text(get(row, "adset"));
    const ad = text(get(row, "ad"));
    // Meta puts an account total row with no names first; counting it would double everything.
    if (hasNames && !campaign && !adset && !ad) { skipped++; continue; }
    // Google Ads and TikTok end with summary rows such as "Total: Account".
    if (/^(total|الإجمالي|المجموع|إجمالي)\b/i.test(campaign) || campaign === "--") { skipped++; continue; }

    const day = parseDate(get(row, "day") ?? null);
    let start = day ?? parseDate(get(row, "starts") ?? null);
    let end = day ?? parseDate(get(row, "ends") ?? null) ?? start;
    if (!start && fallbackPeriod) { start = fallbackPeriod.start; end = fallbackPeriod.end; }
    if (!start || !end) { needsPeriod = true; continue; }
    if (end < start) [start, end] = [end, start];

    const extra: Record<string, number> = {};
    for (const f of ["leads", "purchases", "messages"] as const) {
      const v = parseNumber(get(row, f) ?? null);
      if (v) extra[f] = v;
    }

    const conversions = parseNumber(get(row, "conversions") ?? null);
    const hasResults = map.results !== undefined;
    const linkClicks = map.link_clicks !== undefined ? parseNumber(get(row, "link_clicks") ?? null) : parseNumber(get(row, "clicks") ?? null);
    const resultType = text(get(row, "result_type")) || (!hasResults && map.conversions !== undefined ? "conversions" : "");
    rowCurrency = rowCurrency ?? (/^[A-Za-z]{3}$/.test(text(get(row, "currency"))) ? text(get(row, "currency")).toUpperCase() : null);

    rows.push({
      period_start: start,
      period_end: end,
      campaign: campaign || adset || ad,
      ...(adset ? { adset } : {}),
      ...(ad ? { ad } : {}),
      ...(resultType ? { result_type: resultType } : {}),
      spend: Math.round(parseNumber(get(row, "spend") ?? null) * 100) / 100,
      impressions: Math.round(parseNumber(get(row, "impressions") ?? null)),
      reach: Math.round(parseNumber(get(row, "reach") ?? null)),
      results: hasResults ? parseNumber(get(row, "results") ?? null) : conversions,
      link_clicks: Math.round(linkClicks),
      clicks: Math.round(parseNumber(get(row, "clicks") ?? null)),
      video_views: Math.round(parseNumber(get(row, "video_views") ?? null)),
      ...(Object.keys(extra).length ? { extra } : {}),
    });
  }

  if (!rows.length) return { ...empty, columns, currency, skipped, needsPeriod, error: needsPeriod ? undefined : "no_rows" };

  const daily = rows.every((r) => r.period_start === r.period_end);
  const periodStart = rows.reduce((a, r) => (r.period_start < a ? r.period_start : a), rows[0].period_start);
  const periodEnd = rows.reduce((a, r) => (r.period_end > a ? r.period_end : a), rows[0].period_end);
  return { rows, daily, currency: currency ?? rowCurrency, periodStart, periodEnd, columns, skipped, needsPeriod: false };
}

/** Totals for a preview. Reach is not additive across days, so it is only a rough sum. */
export function sumRows(rows: Pick<MetricRow, "spend" | "impressions" | "reach" | "results" | "link_clicks" | "clicks" | "video_views">[]) {
  return rows.reduce(
    (a, r) => ({
      spend: a.spend + Number(r.spend),
      impressions: a.impressions + Number(r.impressions),
      reach: a.reach + Number(r.reach),
      results: a.results + Number(r.results),
      link_clicks: a.link_clicks + Number(r.link_clicks),
      clicks: a.clicks + Number(r.clicks),
      video_views: a.video_views + Number(r.video_views),
    }),
    { spend: 0, impressions: 0, reach: 0, results: 0, link_clicks: 0, clicks: 0, video_views: 0 },
  );
}

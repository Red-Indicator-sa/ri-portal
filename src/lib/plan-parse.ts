// Reads a content-plan sheet (Excel or CSV rows) into plan rows. Runs in the browser.
import { parseDate, type Cell } from "@/lib/reports/parse";
import type { Platform, PostFormat } from "@/lib/types";

export type PlanRow = {
  planned_on: string;
  platforms: Platform[];
  format: PostFormat;
  title: string;
  details: string;
  reference_url: string;
};

const norm = (v: Cell) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\s_\-:./()]+/g, " ")
    .trim();

const COLUMNS: Record<keyof PlanRow, string[]> = {
  planned_on: ["date", "day", "publish date", "posting date", "التاريخ", "تاريخ", "اليوم", "تاريخ النشر", "موعد النشر"],
  platforms: ["platform", "platforms", "channel", "channels", "المنصه", "المنصات", "منصه", "القناه"],
  format: ["format", "type", "content type", "النوع", "نوع المحتوي", "الشكل", "نوع"],
  title: ["idea", "title", "topic", "concept", "subject", "الفكره", "فكره", "العنوان", "الموضوع", "الافكار"],
  details: ["details", "description", "caption", "copy", "notes", "التفاصيل", "الوصف", "الكابشن", "النص", "ملاحظات", "المحتوي"],
  reference_url: ["link", "reference", "url", "ref", "الرابط", "رابط", "مرجع", "رفرنس"],
};

const PLATFORM_WORDS: [Platform, RegExp][] = [
  ["instagram", /insta|ig\b|انستا|انستج|انستق|انستغ/],
  ["facebook", /face|fb\b|فيس|فيسبوك/],
  ["tiktok", /tik|تيك/],
  ["snapchat", /snap|سناب/],
  ["x", /twitter|^x$|\bx\b|تويتر|اكس/],
  ["linkedin", /linked|لينكد/],
  ["youtube", /you ?tube|يوتيوب/],
];

const FORMAT_WORDS: [PostFormat, RegExp][] = [
  ["carousel", /carousel|كاروسيل|كاروسل|البوم|سلايد/],
  ["reel", /reel|ريل|ريلز|شورت|short/],
  ["story", /stor|ستوري|استوري/],
  ["video", /video|فيديو|موشن|motion/],
  ["article", /article|blog|مقال/],
  ["post", /post|بوست|تصميم|صوره|منشور|image|static/],
];

/** Finds the header row (the first with an "idea" column) and maps every row after it. */
export function parsePlanTable(table: Cell[][], month: string): PlanRow[] {
  const headerIndex = table.findIndex((row) => row.some((c) => COLUMNS.title.includes(norm(c))));
  if (headerIndex < 0) return [];
  const header = table[headerIndex].map(norm);
  const col = Object.fromEntries(
    (Object.keys(COLUMNS) as (keyof PlanRow)[]).map((k) => [k, header.findIndex((h) => COLUMNS[k].includes(h))]),
  ) as Record<keyof PlanRow, number>;

  const rows: PlanRow[] = [];
  for (const row of table.slice(headerIndex + 1)) {
    const get = (k: keyof PlanRow) => (col[k] >= 0 ? row[col[k]] : null);
    const title = String(get("title") ?? "").trim();
    if (!title) continue;
    const platformText = norm(get("platforms"));
    const formatText = norm(get("format"));
    const link = String(get("reference_url") ?? "").trim();
    rows.push({
      planned_on: dateIn(get("planned_on"), month),
      platforms: PLATFORM_WORDS.filter(([, re]) => re.test(platformText)).map(([p]) => p),
      format: FORMAT_WORDS.find(([, re]) => re.test(formatText))?.[0] ?? "post",
      title: title.slice(0, 300),
      details: String(get("details") ?? "").trim().slice(0, 5000),
      reference_url: /^https?:\/\//i.test(link) ? link.slice(0, 2048) : "",
    });
  }
  return rows;
}

/** A full date in the month, or just a day number ("5") meaning that day of the month. */
function dateIn(v: Cell, month: string) {
  const asDay = typeof v === "number" ? v : /^\s*\d{1,2}\s*$/.test(String(v ?? "")) ? Number(v) : null;
  if (asDay && asDay >= 1 && asDay <= 31) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1, asDay));
    return d.getUTCMonth() === m - 1 ? `${month}-${String(asDay).padStart(2, "0")}` : "";
  }
  const iso = parseDate(v);
  return iso && iso.slice(0, 7) === month ? iso : "";
}

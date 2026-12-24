/** Kinds of ad results a monthly goal can count, in the order they are offered. */
export const RESULT_KEYS = [
  "lead", "messaging", "purchase", "link_click", "landing_page_view", "add_to_cart", "app_install",
  "thruplay", "video", "post_engagement", "page_like", "follow", "profile_visit", "conversions", "reach",
] as const;
export type ResultKey = (typeof RESULT_KEYS)[number];

const MATCH: [string, ResultKey | "impressions"][] = [
  ["landing_page_view", "landing_page_view"],
  ["link_click", "link_click"],
  ["messaging", "messaging"],
  ["lead", "lead"],
  ["purchase", "purchase"],
  ["add_to_cart", "add_to_cart"],
  ["thruplay", "thruplay"],
  ["video", "video"],
  ["post_engagement", "post_engagement"],
  ["like", "page_like"],
  ["follow", "follow"],
  ["profile_visit", "profile_visit"],
  ["app_install", "app_install"],
  ["impression", "impressions"],
  ["conversion", "conversions"],
  ["reach", "reach"],
];

/** Maps a platform's result indicator (e.g. "actions:link_click") to one of our keys. */
export function resultKey(raw: string | null | undefined) {
  if (!raw) return null;
  const s = raw.toLowerCase();
  return MATCH.find(([k]) => s.includes(k))?.[1] ?? null;
}

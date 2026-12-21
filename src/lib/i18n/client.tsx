"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Dictionary } from "./en";
import type { Locale } from "./config";

type I18n = { locale: Locale; t: Dictionary };
const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ value, children }: { value: I18n; children: ReactNode }) {
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}

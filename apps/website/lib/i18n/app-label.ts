"use client";
import { useT } from "./client";
import vi from "../../messages/vi/app";
const labelKeys = new Map(Object.entries(vi).map(([key, value]) => [value, key as keyof typeof vi]));
/** Transitional route/section labels shared with untranslated learning screens. */
export function useAppLabel() {
  const t = useT("app");
  return (label: string) => { const key = labelKeys.get(label); return key ? t(key) : label; };
}

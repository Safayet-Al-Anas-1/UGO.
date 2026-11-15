import { useCallback } from "react";
import { create } from "zustand";
import { I18n } from "i18n-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocales } from "expo-localization";
import en from "./en.json";
import bn from "./bn.json";

const KEY = "ugo.lang";
export type Lang = "en" | "bn";

export const i18n = new I18n({ en, bn });
i18n.enableFallback = true;
i18n.defaultLocale = "en";

const deviceLang = getLocales()[0]?.languageCode ?? "en";
const initialLang: Lang = deviceLang.startsWith("bn") ? "bn" : "en";
i18n.locale = initialLang;

interface LocaleState {
  lang: Lang;
  setLang: (lang: Lang) => Promise<void>;
  restoreLocale: () => Promise<void>;
}

export const useLocaleStore = create<LocaleState>((set) => ({
  lang: initialLang,
  setLang: async (lang) => {
    i18n.locale = lang;
    set({ lang });
    await AsyncStorage.setItem(KEY, lang);
  },
  restoreLocale: async () => {
    const saved = await AsyncStorage.getItem(KEY);
    if (saved === "en" || saved === "bn") {
      i18n.locale = saved;
      set({ lang: saved });
    }
  },
}));

export function useT() {
  useLocaleStore((s) => s.lang);
  return useCallback(
    (scope: string, opts?: Record<string, unknown>): string => i18n.t(scope, opts) as string,
    [],
  );
}

export async function persistLocale(lang: Lang) {
  await useLocaleStore.getState().setLang(lang);
}

export async function restoreLocale() {
  await useLocaleStore.getState().restoreLocale();
}
"use client";
import { useEffect, useState } from "react";
import { DISH_TAGS, LANGUAGES, type DishTag, type LanguageCode } from "../../lib/guest-menu.mjs";

const KEY = "grwsure-menu-language";

/**
 * The guest's chosen menu language, remembered on their phone. English (null) until they
 * pick one, and whenever the saved choice has no translations on this menu.
 */
export function useMenuLanguage(available: LanguageCode[]) {
  const [language, setLanguage] = useState<LanguageCode | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY) as LanguageCode | null;
      if (saved && available.includes(saved)) setLanguage(saved);
    } catch { /* private browsing: stay in English */ }
  }, [available]);
  const choose = (next: LanguageCode | null) => {
    setLanguage(next);
    try { if (next) localStorage.setItem(KEY, next); else localStorage.removeItem(KEY); } catch { /* not saved */ }
  };
  return [language, choose] as const;
}

export function LanguagePicker({ available, language, onChange, className = "menu-languages" }: {
  available: LanguageCode[]; language: LanguageCode | null; onChange: (language: LanguageCode | null) => void; className?: string;
}) {
  if (!available.length) return null;
  const options = [{ code: null, name: "English", english: "English" }, ...LANGUAGES.filter(l => available.includes(l.code))];
  return <div className={className} role="group" aria-label="Menu language">
    {options.map(option => <button type="button" key={option.code ?? "en"} lang={option.code ?? "en"}
      aria-pressed={language === option.code} aria-label={option.code ? `${option.name} (${option.english})` : "English"}
      onClick={() => onChange(option.code)}>{option.name}</button>)}
  </div>;
}

/** Food labels such as "Contains egg" or "Jain". */
export function DishTags({ tags }: { tags: DishTag[] }) {
  if (!tags.length) return null;
  return <ul className="dish-tags" aria-label="Food labels">
    {tags.map(tag => <li key={tag} className={"dish-tag tag-" + tag}>{DISH_TAGS[tag]}</li>)}
  </ul>;
}

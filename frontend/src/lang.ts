/** The language a patient wants their medicine explained in. Kept on this phone. */
export const LANGS: [string, string, string][] = [
  // code, name in that language, name in English
  ["en", "English", "English"],
  ["zh", "中文", "Chinese"],
  ["ms", "Melayu", "Malay"],
  ["ta", "தமிழ்", "Tamil"],
];
const KEY = "dosely.pref_lang";

export function prefLang(): string {
  try {
    return localStorage.getItem(KEY) || "en";
  } catch {
    return "en";
  }
}

export function setPrefLang(code: string) {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* private mode: the choice just won't be remembered */
  }
}

export function langName(code: string): string {
  return LANGS.find(([k]) => k === code)?.[1] ?? "English";
}

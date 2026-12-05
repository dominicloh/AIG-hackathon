import { useEffect, useState } from "react";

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
  window.dispatchEvent(new CustomEvent("dosely-lang", { detail: code }));
}

/** The home screen and menu, in the patient's language. Anything not listed stays in English.
 *  Translations still need checking by native speakers. */
const T: Record<string, Record<string, string>> = {
  zh: {
    "Get started": "开始使用", "Scan your first medicine label": "扫描您的第一张药物标签",
    "We'll read it with you and explain it simply.": "我们会和您一起看，并用简单的话解释。", "Scan a label": "扫描标签",
    "Explain my medicine in": "药物说明语言", "English stays one tap away. You can change this any time.": "随时可以切换回英文，也可以随时更改。",
    "Ask my care team": "问我的医护团队", "Your care team is online now": "您的医护团队现在在线", "Leave a message, any time": "随时可以留言",
    "Home": "首页", "Scan": "扫描", "Care team": "医护团队",
    "Due now": "现在服药", "Next dose": "下一次服药", "I took it": "我已服药", "I took them": "我已服药",
    "All done today": "今天已完成", "You've taken today's medicine": "您今天的药已经吃了", "Take now": "现在服用", "Later": "稍后", "Done": "已完成", "Today": "今天",
  },
  ms: {
    "Get started": "Mula", "Scan your first medicine label": "Imbas label ubat pertama anda",
    "We'll read it with you and explain it simply.": "Kami akan membacanya bersama anda dan menerangkannya dengan mudah.", "Scan a label": "Imbas label",
    "Explain my medicine in": "Bahasa penerangan ubat", "English stays one tap away. You can change this any time.": "Bahasa Inggeris sentiasa boleh dipilih semula. Anda boleh menukarnya bila-bila masa.",
    "Ask my care team": "Tanya pasukan penjagaan saya", "Your care team is online now": "Pasukan penjagaan anda dalam talian sekarang", "Leave a message, any time": "Tinggalkan mesej, bila-bila masa",
    "Home": "Utama", "Scan": "Imbas", "Care team": "Pasukan penjagaan",
    "Due now": "Masa makan ubat", "Next dose": "Dos seterusnya", "I took it": "Saya sudah makan", "I took them": "Saya sudah makan",
    "All done today": "Selesai hari ini", "You've taken today's medicine": "Anda sudah makan ubat hari ini", "Take now": "Makan sekarang", "Later": "Nanti", "Done": "Selesai", "Today": "Hari ini",
  },
  ta: {
    "Get started": "தொடங்குங்கள்", "Scan your first medicine label": "உங்கள் முதல் மருந்து லேபிளை ஸ்கேன் செய்யுங்கள்",
    "We'll read it with you and explain it simply.": "நாங்கள் உங்களுடன் சேர்ந்து படித்து, எளிமையாக விளக்குவோம்.", "Scan a label": "லேபிளை ஸ்கேன் செய்யுங்கள்",
    "Explain my medicine in": "மருந்து விளக்க மொழி", "English stays one tap away. You can change this any time.": "ஆங்கிலத்திற்கு எப்போதும் மாறலாம். இதை எப்போது வேண்டுமானாலும் மாற்றலாம்.",
    "Ask my care team": "என் பராமரிப்புக் குழுவிடம் கேளுங்கள்", "Your care team is online now": "உங்கள் பராமரிப்புக் குழு இப்போது இணையத்தில் உள்ளது", "Leave a message, any time": "எப்போது வேண்டுமானாலும் செய்தி அனுப்புங்கள்",
    "Home": "முகப்பு", "Scan": "ஸ்கேன்", "Care team": "பராமரிப்புக் குழு",
    "Due now": "இப்போது எடுக்கவும்", "Next dose": "அடுத்த டோஸ்", "I took it": "எடுத்துவிட்டேன்", "I took them": "எடுத்துவிட்டேன்",
    "All done today": "இன்று முடிந்தது", "You've taken today's medicine": "இன்றைய மருந்தை எடுத்துவிட்டீர்கள்", "Take now": "இப்போது எடுக்கவும்", "Later": "பின்னர்", "Done": "முடிந்தது", "Today": "இன்று",
  },
};

/** Current language plus a translate function; re-renders when the patient changes language. */
export function useLang(): [string, (s: string) => string] {
  const [lang, setLang] = useState(prefLang);
  useEffect(() => {
    const on = (e: Event) => setLang((e as CustomEvent).detail);
    window.addEventListener("dosely-lang", on);
    return () => window.removeEventListener("dosely-lang", on);
  }, []);
  return [lang, (s: string) => T[lang]?.[s] ?? s];
}

export function langName(code: string): string {
  return LANGS.find(([k]) => k === code)?.[1] ?? "English";
}

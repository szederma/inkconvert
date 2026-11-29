export type LanguageId = "en" | "hu" | "de" | "fr" | "es" | "pl" | "it";

export interface LanguageDef {
  id: LanguageId;
  label: string;
  nativeLabel: string;
  /** Extra letters beyond a–z / A–Z (NFC). */
  letters: string[];
  /** Optional ligatures / digraphs useful for that language. */
  ligatures: string[];
  sample: string;
}

export const LANGUAGES: Record<LanguageId, LanguageDef> = {
  en: {
    id: "en",
    label: "English",
    nativeLabel: "English",
    letters: [],
    /** Most common English joins only — enough for natural spacing. */
    ligatures: ["th", "er", "in", "on", "an", "ing", "ch", "sh", "qu"],
    sample: "Thanks again for yesterday, it was really lovely to catch up.",
  },
  hu: {
    id: "hu",
    label: "Hungarian",
    nativeLabel: "Magyar",
    letters: [
      "á", "é", "í", "ó", "ö", "ő", "ú", "ü", "ű",
      "Á", "É", "Í", "Ó", "Ö", "Ő", "Ú", "Ü", "Ű",
    ],
    ligatures: ["sz", "cs", "zs", "gy", "ny", "ty", "ly"],
    sample: "Köszönöm szépen a segítséget, hamarosan jelentkezem.",
  },
  de: {
    id: "de",
    label: "German",
    nativeLabel: "Deutsch",
    letters: ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"],
    ligatures: ["ch", "sch", "ei", "ie", "st"],
    sample: "Vielen Dank für alles, bis bald und schöne Grüße!",
  },
  fr: {
    id: "fr",
    label: "French",
    nativeLabel: "Français",
    letters: [
      "à", "â", "æ", "ç", "é", "è", "ê", "ë", "ï", "î", "ô", "œ", "ù", "û", "ü", "ÿ",
      "À", "Â", "Æ", "Ç", "É", "È", "Ê", "Ë", "Ï", "Î", "Ô", "Œ", "Ù", "Û", "Ü", "Ÿ",
    ],
    ligatures: ["qu", "ch", "eau"],
    sample: "Merci beaucoup pour cette belle journée, à très bientôt.",
  },
  es: {
    id: "es",
    label: "Spanish",
    nativeLabel: "Español",
    letters: ["á", "é", "í", "ñ", "ó", "ú", "ü", "Á", "É", "Í", "Ñ", "Ó", "Ú", "Ü", "¿", "¡"],
    ligatures: ["ll", "ch", "rr"],
    sample: "¡Muchas gracias por todo! Nos vemos pronto.",
  },
  pl: {
    id: "pl",
    label: "Polish",
    nativeLabel: "Polski",
    letters: [
      "ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż",
      "Ą", "Ć", "Ę", "Ł", "Ń", "Ó", "Ś", "Ź", "Ż",
    ],
    ligatures: ["ch", "cz", "sz", "rz"],
    sample: "Dziękuję bardzo za pomoc, do zobaczenia wkrótce.",
  },
  it: {
    id: "it",
    label: "Italian",
    nativeLabel: "Italiano",
    letters: ["à", "è", "é", "ì", "í", "ò", "ó", "ù", "ú", "À", "È", "É", "Ì", "Ò", "Ù"],
    ligatures: ["ch", "gl", "gn"],
    sample: "Grazie mille per la bella giornata, a presto!",
  },
};

export const LANGUAGE_IDS = Object.keys(LANGUAGES) as LanguageId[];

/** Fixed display / sheet order — never depends on click order. */
const LANGUAGE_RANK = new Map(LANGUAGE_IDS.map((id, i) => [id, i]));

export function isLanguageId(v: unknown): v is LanguageId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(LANGUAGES, v);
}

/**
 * Normalize language ids for sheets and coverage.
 * Always includes English, dedupes, and sorts into a stable canonical order so
 * the same language set always produces the same letter layout.
 */
export function normalizeLanguageIds(input: unknown): LanguageId[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(",") : ["en"];
  const seen = new Set<LanguageId>();
  for (const item of raw) {
    const id = String(item).trim().toLowerCase();
    if (!isLanguageId(id)) continue;
    seen.add(id);
  }
  seen.add("en"); // Latin alphabet base always included
  return LANGUAGE_IDS.filter((id) => seen.has(id)).sort(
    (a, b) => (LANGUAGE_RANK.get(a) ?? 99) - (LANGUAGE_RANK.get(b) ?? 99),
  );
}

/** Supported languages named in an Accept-Language header (e.g. "hu-HU,hu;q=0.9,en;q=0.8"). */
export function languagesFromAcceptLanguage(header: string | null | undefined): LanguageId[] {
  const tags = (header ?? "")
    .split(",")
    .map((part) => part.split(";")[0]!.trim().slice(0, 2).toLowerCase());
  return normalizeLanguageIds(tags);
}

/**
 * Stable sheet character order: pairs after single letters; same base letter kept
 * together (á ä â…); lowercase before uppercase. Independent of language click order.
 */
export function compareSheetChars(a: string, b: string): number {
  const left = a.normalize("NFC");
  const right = b.normalize("NFC");
  const leftMulti = [...left].length > 1;
  const rightMulti = [...right].length > 1;
  if (leftMulti !== rightMulti) return leftMulti ? 1 : -1;
  if (leftMulti && rightMulti) {
    return left.localeCompare(right, "en", { sensitivity: "variant", numeric: true });
  }
  const base = left.localeCompare(right, "en", { sensitivity: "base", numeric: true });
  if (base !== 0) return base;
  const caseFold = left.localeCompare(right, "en", { caseFirst: "lower", sensitivity: "accent" });
  if (caseFold !== 0) return caseFold;
  return left.localeCompare(right, "en");
}

/** Dedupe + stable sort for sheet / review lists. */
export function uniqueSortedChars(chars: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of chars) {
    const c = String(raw ?? "").normalize("NFC");
    if (!c || seen.has(c)) continue;
    seen.add(c);
    out.push(c);
  }
  out.sort(compareSheetChars);
  return out;
}

const range = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let c = from.charCodeAt(0); c <= to.charCodeAt(0); c++) out.push(String.fromCharCode(c));
  return out;
};

export const CORE_LOWER = range("a", "z");
export const CORE_UPPER = range("A", "Z");
export const CORE_DIGITS = range("0", "9");
export const CORE_PUNCT = [
  ".", ",", ";", ":", "!", "?", "-", "–", "(", ")", "'", '"', "/", "&", "@", "%", "+", "=",
];

export interface CharGroup {
  id: string;
  label: string;
  chars: string[];
}

/** Full sheet character list for the selected languages (NFC, unique — ü once even if HU+DE). */
export function sheetCharsForLanguages(langs: LanguageId[]): string[] {
  const ids = normalizeLanguageIds(langs);
  const specials = uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].letters));
  const pairs = uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].ligatures));
  return [...CORE_LOWER, ...CORE_UPPER, ...CORE_DIGITS, ...CORE_PUNCT, ...specials, ...pairs];
}

/** UI groups — special letters merged once across languages (no duplicate ü sections). */
export function groupsForLanguages(langs: LanguageId[]): CharGroup[] {
  const ids = normalizeLanguageIds(langs);
  const groups: CharGroup[] = [
    { id: "lower", label: "Lowercase a–z", chars: CORE_LOWER },
    { id: "upper", label: "Uppercase A–Z", chars: CORE_UPPER },
    { id: "digits", label: "Digits", chars: CORE_DIGITS },
    { id: "punct", label: "Punctuation", chars: CORE_PUNCT },
  ];
  const specials = uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].letters));
  if (specials.length) {
    groups.push({ id: "specials", label: "Accented letters", chars: specials });
  }
  const pairs = uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].ligatures));
  if (pairs.length) {
    groups.push({ id: "pairs", label: "Common letter pairs", chars: pairs });
  }
  return groups;
}

/** Characters required to mark a hand as ready (punct optional). */
export function requiredCharsForLanguages(langs: LanguageId[]): string[] {
  const ids = normalizeLanguageIds(langs);
  const specials = uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].letters));
  return [...CORE_LOWER, ...CORE_UPPER, ...CORE_DIGITS, ...specials];
}

export function coverageStats(
  coverage: Record<string, number> | null | undefined,
  langs: LanguageId[],
) {
  const cov = coverage ?? {};
  const required = requiredCharsForLanguages(langs);
  const all = sheetCharsForLanguages(langs);
  const requiredHave = required.filter((c) => (cov[c] ?? 0) > 0).length;
  const allHave = all.filter((c) => (cov[c] ?? 0) > 0).length;
  const ready = requiredHave >= Math.ceil(required.length * 0.9);
  return {
    required,
    all,
    requiredHave,
    requiredTotal: required.length,
    allHave,
    allTotal: all.length,
    ready,
    pctRequired: Math.round((requiredHave / Math.max(1, required.length)) * 100),
    pctAll: Math.round((allHave / Math.max(1, all.length)) * 100),
    missingRequired: required.filter((c) => !(cov[c] > 0)),
  };
}

/** Starter text for Create: a short plain note, plus one line per extra language so its letters show. */
export function sampleTextForLanguages(langs: LanguageId[]): string {
  const extras = normalizeLanguageIds(langs)
    .filter((id) => id !== "en")
    .map((id) => LANGUAGES[id].sample);
  return [
    "Dear Anna,",
    "",
    `${LANGUAGES.en.sample} I hope the rest of your week goes well and that we can meet again soon.`,
    ...(extras.length ? ["", ...extras] : []),
    "",
    "Best wishes,",
    "Mark",
  ].join("\n");
}

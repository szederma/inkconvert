import {
  LANGUAGES,
  normalizeLanguageIds,
  type LanguageId,
  CORE_LOWER,
  CORE_UPPER,
  CORE_DIGITS,
  CORE_PUNCT,
  groupsForLanguages,
  uniqueSortedChars,
  compareSheetChars,
  type CharGroup,
} from "./languages";

/** How many times to ask for each kind of sample. */
export const SAMPLE_COUNTS = {
  /** a–z, A–Z, digits, accented letters, punctuation */
  core: 3,
  /** Common digraphs / letter pairs — same as single letters */
  pair: 3,
  /** punctuation — same as letters for natural variation */
  punct: 3,
} as const;

export type SlotKind = "glyph" | "pair" | "sentence";

export interface SheetSlot {
  /** Stable index across the whole notebook (for labels / parse). */
  index: number;
  char: string;
  /** 0-based sample index for this character within the sheet. */
  variantIndex: number;
  /** How many samples this character has on the sheet. */
  sampleTotal: number;
  kind: SlotKind;
  groupId: string;
  groupLabel: string;
  /** For sentence slots: full prompt text. */
  prompt?: string;
}

/** Special letters across selected languages, each character once (ü shared by HU/DE, etc.). */
export function uniqueSpecialLetters(langs: LanguageId[]): string[] {
  const ids = normalizeLanguageIds(langs);
  return uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].letters));
}

/** Most common digraphs for selected languages only (deduped, stable A–Z order). */
export function uniquePairs(langs: LanguageId[]): string[] {
  const ids = normalizeLanguageIds(langs);
  return uniqueSortedChars(ids.flatMap((id) => LANGUAGES[id].ligatures));
}

export function sentencePromptsForLanguages(langs: LanguageId[]): string[] {
  const ids = normalizeLanguageIds(langs);
  const prompts = ["The quick brown fox jumps over a lazy dog."];
  if (ids.includes("hu")) {
    prompts.push("Jó reggelt! Őszinte üdvözlet mindenkinek.");
  }
  if (ids.includes("de")) {
    prompts.push("Schöne Grüße aus München.");
  }
  if (ids.includes("fr")) {
    prompts.push("Café, croissants et été sur la terrasse.");
  }
  if (ids.includes("es")) {
    prompts.push("¡Hola! Mañana será un día genial.");
  }
  if (ids.includes("pl")) {
    prompts.push("Dzień dobry, cześć wszystkim!");
  }
  if (ids.includes("it")) {
    prompts.push("Buongiorno, un caffè per favore.");
  }
  if (prompts.length === 1) {
    prompts.push("Please write this line in your normal handwriting.");
  }
  return prompts;
}

/**
 * Box layout generations. Sheets carry their version so uploads rebuild the exact boxes the
 * user filled, even after the layout changes.
 * 1: accented letters share one section (á Á ä Ä…).
 * 2: accented small letters and accented capitals get separate sections (á ä… then Á Ä…).
 */
export const SHEET_LAYOUT_VERSION = 2;

export function normalizeLayoutVersion(v: unknown): number {
  const n = Math.floor(Number(v));
  return n >= 1 && n <= SHEET_LAYOUT_VERSION ? n : 1;
}

/** True for letters with a distinct capital form written in capitals (Í, Æ, Ÿ…). */
export function isCapitalLetter(char: string): boolean {
  return char !== char.toLowerCase() && char === char.toUpperCase();
}

/** Accented letters in sheet order; from layout 2, small letters come before capitals. */
function orderSpecials(sorted: string[], layout: number): string[] {
  if (layout < 2) return sorted;
  return [...sorted.filter((c) => !isCapitalLetter(c)), ...sorted.filter(isCapitalLetter)];
}

/**
 * Ordered sheet slots: multi-sample glyphs, a few common pairs, then sentences.
 * Cross-language duplicates (e.g. ü) appear only once.
 */
export function buildSheetSlots(
  langsInput: LanguageId[] = ["en"],
  layout: number = SHEET_LAYOUT_VERSION,
): SheetSlot[] {
  const langs = normalizeLanguageIds(langsInput);
  const chars = [
    ...CORE_LOWER,
    ...CORE_UPPER,
    ...CORE_DIGITS,
    ...CORE_PUNCT,
    ...orderSpecials(uniqueSpecialLetters(langs), layout),
    ...uniquePairs(langs),
  ];
  return fullSheetSlots(chars, langs, layout);
}

export const CUSTOM_SHEET_MAX_CHARS = 240;

const CHAR_GROUP_ORDER = [
  "lower",
  "upper",
  "digits",
  "punct",
  "specials",
  "specials-upper",
  "pairs",
  "other",
] as const;
export type CharGroupId = (typeof CHAR_GROUP_ORDER)[number];

const GROUP_TITLES: Record<CharGroupId, string> = {
  lower: "Lowercase",
  upper: "Uppercase",
  digits: "Digits",
  punct: "Punctuation",
  specials: "Accented letters",
  "specials-upper": "Accented capitals",
  pairs: "Letter pairs",
  other: "Other characters",
};

/** Section of a character on "selected letters" sheets and in the UI. */
export function charGroupOf(char: string, layout: number = SHEET_LAYOUT_VERSION): CharGroupId {
  const c = char.normalize("NFC");
  if ([...c].length > 1) return "pairs";
  if (CORE_LOWER.includes(c)) return "lower";
  if (CORE_UPPER.includes(c)) return "upper";
  if (CORE_DIGITS.includes(c)) return "digits";
  if (CORE_PUNCT.includes(c)) return "punct";
  if (/\p{L}/u.test(c)) return layout >= 2 && isCapitalLetter(c) ? "specials-upper" : "specials";
  return "other";
}

/**
 * Section of a character on the full sheet. Unlike `charGroupOf`, marks such as ¿ ¡ stay with the
 * accented letters, exactly as the full sheet has always drawn them.
 */
function fullSheetGroupOf(char: string, layout: number): CharGroupId {
  const g = charGroupOf(char, layout);
  return g === "other" ? "specials" : g;
}

const FULL_SHEET_LABELS: Record<CharGroupId, string> = {
  lower: "Lowercase  ·  write each letter 3 times",
  upper: "Uppercase  ·  write each letter 3 times",
  digits: "Digits  ·  write each 3 times",
  punct: "Punctuation  ·  write each 3 times",
  specials: "Accented small letters  ·  write each 3 times",
  "specials-upper": "Accented CAPITALS  ·  write each capital 3 times",
  pairs: "Common letter pairs  ·  write each pair as one unit  ·  3 times",
  other: "Other characters  ·  write each 3 times",
};
const LEGACY_SPECIALS_LABEL = "Accented letters  ·  each once across languages  ·  write 3 times";

function fullSheetSlots(charsInput: string[], langs: LanguageId[], layout: number): SheetSlot[] {
  const seen = new Set<string>();
  const slots: SheetSlot[] = [];
  let index = 0;
  for (const raw of charsInput) {
    const char = String(raw ?? "").normalize("NFC");
    if (!char || char.startsWith("__") || seen.has(char)) continue;
    seen.add(char);
    const groupId = fullSheetGroupOf(char, layout);
    const copies =
      groupId === "pairs" ? SAMPLE_COUNTS.pair : groupId === "punct" ? SAMPLE_COUNTS.punct : SAMPLE_COUNTS.core;
    const label =
      layout < 2 && groupId === "specials" ? LEGACY_SPECIALS_LABEL : FULL_SHEET_LABELS[groupId];
    for (let v = 0; v < copies; v++) {
      slots.push({
        index: index++,
        char,
        variantIndex: v,
        sampleTotal: copies,
        kind: groupId === "pairs" ? "pair" : "glyph",
        groupId,
        groupLabel: label,
      });
    }
  }

  for (const prompt of sentencePromptsForLanguages(langs)) {
    slots.push({
      index: index++,
      char: "__sentence__",
      variantIndex: 0,
      sampleTotal: 1,
      kind: "sentence",
      groupId: "sentences",
      groupLabel: "Sentences  ·  teaches your word & letter spacing",
      prompt,
    });
  }
  return slots;
}

/**
 * Slots for a custom "fill the gaps" sheet: only the chosen characters, grouped like the full
 * sheet, `copies` samples each. No sentences — spacing stays as already learned.
 */
export function buildCustomSlots(
  charsInput: string[],
  copies: number,
  layout: number = SHEET_LAYOUT_VERSION,
): SheetSlot[] {
  const n = Math.max(1, Math.min(5, Math.floor(copies) || 3));
  const seen = new Set<string>();
  const chars: string[] = [];
  for (const raw of charsInput) {
    const c = String(raw ?? "").normalize("NFC");
    if (!c || c === " " || c.startsWith("__") || seen.has(c) || [...c].length > 4) continue;
    seen.add(c);
    chars.push(c);
    if (chars.length >= CUSTOM_SHEET_MAX_CHARS) break;
  }
  const coreRank = new Map(
    [...CORE_LOWER, ...CORE_UPPER, ...CORE_DIGITS, ...CORE_PUNCT].map((c, i) => [c, i]),
  );
  const byGroup = new Map<CharGroupId, string[]>();
  for (const c of chars) {
    const g = charGroupOf(c, layout);
    const list = byGroup.get(g) ?? [];
    list.push(c);
    byGroup.set(g, list);
  }

  const slots: SheetSlot[] = [];
  let index = 0;
  for (const groupId of CHAR_GROUP_ORDER) {
    const list = byGroup.get(groupId);
    if (!list?.length) continue;
    list.sort((a, b) => {
      const ra = coreRank.get(a);
      const rb = coreRank.get(b);
      if (ra !== undefined || rb !== undefined) {
        return (ra ?? 1e9) - (rb ?? 1e9) || compareSheetChars(a, b);
      }
      return compareSheetChars(a, b);
    });
    const label = `${GROUP_TITLES[groupId]}  ·  write each ${n === 1 ? "once" : `${n} times`}`;
    for (const char of list) {
      for (let v = 0; v < n; v++) {
        slots.push({
          index: index++,
          char,
          variantIndex: v,
          sampleTotal: n,
          kind: groupId === "pairs" ? "pair" : "glyph",
          groupId,
          groupLabel: label,
        });
      }
    }
  }
  return slots;
}

/** Unique character keys needed for coverage (ignores sentence placeholders). */
export function sheetCharsForLanguages(langs: LanguageId[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slot of buildSheetSlots(langs)) {
    if (slot.kind === "sentence") continue;
    if (seen.has(slot.char)) continue;
    seen.add(slot.char);
    out.push(slot.char);
  }
  return out;
}

/**
 * Rebuild full-sheet slots from the character order embedded in a downloaded sheet.
 * Uses the same builder as the download, so every box maps back to the character printed on it.
 */
export function buildSlotsFromCharOrder(
  charsInput: string[],
  langsInput: LanguageId[] = ["en"],
  layout = 1,
): SheetSlot[] {
  return fullSheetSlots(charsInput, normalizeLanguageIds(langsInput), normalizeLayoutVersion(layout));
}

/** Groups for UI / PDF headers — specials merged once across languages. */
export function sheetGroupsForLanguages(langs: LanguageId[]): CharGroup[] {
  const ids = normalizeLanguageIds(langs);
  const groups: CharGroup[] = [
    { id: "lower", label: "Lowercase a–z", chars: CORE_LOWER },
    { id: "upper", label: "Uppercase A–Z", chars: CORE_UPPER },
    { id: "digits", label: "Digits", chars: CORE_DIGITS },
    { id: "punct", label: "Punctuation", chars: CORE_PUNCT },
  ];
  const specials = uniqueSpecialLetters(ids);
  if (specials.length) {
    groups.push({ id: "specials", label: "Accented letters", chars: specials });
  }
  const pairs = uniquePairs(ids);
  if (pairs.length) {
    groups.push({ id: "pairs", label: "Common letter pairs", chars: pairs });
  }
  return groups;
}

/** @deprecated Prefer sheetGroupsForLanguages for sheet UI. */
export { groupsForLanguages };

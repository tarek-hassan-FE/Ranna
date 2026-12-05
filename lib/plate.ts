// Egyptian plates are 1-3 Arabic letters and up to 4 digits (ص ن ب 1234). Anything else (foreign, diplomatic,
// police, army, temporary, motorcycle) is kept as plain text. Nothing here ever rejects a plate.
//
// plateKey() must stay identical to public.ranna_plate_key in supabase/migrations: a test compares them.

const groups: readonly [string, string][] = [
  ["ا", "أإآٱ"], ["ي", "ىئیې"], ["ه", "ةھہە"], ["و", "ؤ"], ["ك", "کڪ"],
];
const folded = new Map(groups.flatMap(([to, from]) => [...from].map(c => [c, to] as const)));
// Spaces, dashes, common separators, tatweel, diacritics and invisible direction marks.
const separators = /[\u0009-\u000D\u0020\u00A0\u002D\u2010-\u2015_.,\/|:\u060C\u0640\u064B-\u065F\u0670\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

const latinDigits = (value: string) => value.replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));

/** One form for matching and search: letters then digits, no separators, look-alike letters folded. "" when there is nothing to match. */
export function plateKey(value: string | null | undefined): string {
  const compact = latinDigits(value ?? "").replace(separators, "").replace(/[a-z]/g, c => c.toUpperCase())
    .replace(/[أإآٱىئیېةھہەؤکڪ]/g, c => folded.get(c)!);
  return compact.replace(/^([0-9]+)([\u0621-\u064A]+)$/, "$2$1");
}
export const samePlate = (a: string | null | undefined, b: string | null | undefined) => plateKey(a) === plateKey(b);

/** The letters printed on Egyptian plates, in alphabetical order. */
export const plateLetters = [..."أبجدرسصطعفقلمنهوى"] as const;
const onPlates = new Set(plateLetters.map(letter => plateKey(letter)));

export type PlateParts = { letters: string; digits: string };

/** What was typed, split into its two boxes. Letters keep the form they were typed in. */
export function splitPlate(value: string): PlateParts {
  const text = latinDigits(value).replace(separators, "");
  return { letters: text.replace(/[^\p{L}]/gu, ""), digits: text.replace(/[^0-9]/g, "") };
}
/** Stored text: spaced letters, then digits. Fits the 24-character plate limit. */
export function joinPlate({ letters, digits }: PlateParts): string {
  return [[...letters].slice(0, 6).join(" "), digits.slice(0, 8)].filter(Boolean).join(" ");
}
/** The two parts when the text is an Egyptian plate, however it was typed; otherwise null (shown as plain text). */
export function egyptianPlate(value: string | null | undefined): PlateParts | null {
  if (!value || !/^[\u0621-\u064A]{1,3}[0-9]{1,4}$/.test(plateKey(value))) return null;
  const parts = splitPlate(value);
  return [...parts.letters].every(letter => onPlates.has(plateKey(letter))) ? parts : null;
}

export type PlateWarning = "letters-missing" | "letters" | "digits-missing" | "digits";
/** Soft hints for the structured field. They never stop a registration. */
export function plateWarning({ letters, digits }: PlateParts): PlateWarning | null {
  if (!letters && !digits) return null;
  if (!letters) return "letters-missing";
  if ([...letters].length > 3 || ![...letters].every(letter => onPlates.has(plateKey(letter)))) return "letters";
  if (!digits) return "digits-missing";
  return digits.length > 4 ? "digits" : null;
}
/** Enough of a plate to look a car up without guessing: at least 4 characters, with a digit. */
export const plateSearchable = (value: string) => { const key = plateKey(value); return key.length >= 4 && /[0-9]/.test(key); };

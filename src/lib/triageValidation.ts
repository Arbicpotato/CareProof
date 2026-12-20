/**
 * Lightweight client/server check to reject obviously non-clinical gibberish
 * (e.g. "dadadadad", "111111", "asdfghjk") before running AI triage.
 */
export function isGibberishText(input: string): boolean {
  const s = input.trim().toLowerCase();
  if (!s) return false;
  // Repeated single character (e.g. "aaaaaa", "111111") or punctuation-only
  if (!/[a-z]{2,}/i.test(s)) return true;
  const compact = s.replace(/[^a-z]/g, "");
  if (compact.length >= 4 && new Set(compact).size <= 2) return true;
  // Repeated 1-3 char syllable pattern (e.g. "dadadadad", "hahaha", "abcabc")
  if (compact.length >= 6 && /^([a-z]{1,3})\1{2,}/.test(compact)) return true;
  // Keyboard mash / single long word with no vowels
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length === 1 && compact.length >= 8 && !/[aeiou]{1}/.test(compact)) return true;
  return false;
}

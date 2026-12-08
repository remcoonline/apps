/**
 * Evidence strings are built from untrusted page content. Before anything
 * leaves the server it goes through sanitizeEvidence(): no tags, no control
 * characters, no angle brackets, collapsed whitespace, length-capped.
 * React escapes output too — this is defense in depth, and keeps raw HTML
 * out of webhook payloads.
 */
const MAX_EVIDENCE = 220;

export function sanitizeText(input: unknown, max = MAX_EVIDENCE): string {
  if (input === null || input === undefined) return '';
  let s = String(input);
  s = s.replace(/<[^>]*>/g, ' '); // strip tags
  s = s.replace(/[<>]/g, ''); // any stray brackets
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, max - 1).trimEnd() + '…';
  return s;
}

export const sanitizeEvidence = (s: unknown) => sanitizeText(s, MAX_EVIDENCE);

/** Short quote of page content for evidence, e.g. a heading. */
export const quote = (s: unknown, max = 70) => `“${sanitizeText(s, max)}”`;

/**
 * Removes emoji from a line of interface text. Status and feedback strings are rendered next to
 * an SVG icon, so the pictographs that some data strings still carry would be doubled up.
 * Plain symbols used in questions (→, ×, ÷, ✓ as text) are left alone.
 */
export function cleanText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/\p{Extended_Pictographic}️|\p{Emoji_Presentation}|[\u{1F3FB}-\u{1F3FF}‍️]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([!?.,:;])/g, '$1')
    .trim();
}

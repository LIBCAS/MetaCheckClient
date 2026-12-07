export const CONFIDENCE_COLOR_KEYS = ['none', 'low', 'medium', 'high', 'imported', 'edited'] as const;
export type ConfidenceColors = Partial<Record<(typeof CONFIDENCE_COLOR_KEYS)[number], string>>;

/** Invalid or omitted overrides keep the defaults supplied by the stylesheet. */
export function applyConfidenceColors(colors: unknown, target: HTMLElement): void {
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return;
  for (const key of CONFIDENCE_COLOR_KEYS) {
    const color: unknown = Reflect.get(colors, key);
    if (typeof color === 'string' && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color.trim())) {
      target.style.setProperty(`--app-confidence-${key}`, color.trim());
    }
  }
}

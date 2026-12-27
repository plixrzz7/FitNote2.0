import type { Product } from '../types/fitnote';

export interface SwatchStyle {
  label: string;
  hex: string;
  isLight?: boolean;
  isStriped?: boolean;
}

const COLOR_MAP: Record<string, { hex: string; isLight?: boolean; isStriped?: boolean }> = {
  black: { hex: '#141518' },
  noir: { hex: '#141518' },
  'washed black': { hex: '#282a30' },
  'faded black': { hex: '#30333a' },
  charcoal: { hex: '#3b3e45' },
  anthracite: { hex: '#34373e' },
  slate: { hex: '#555d69' },
  'dark grey': { hex: '#4c5058' },
  'dark gray': { hex: '#4c5058' },
  grey: { hex: '#8c9098' },
  gray: { hex: '#8c9098' },
  heather: { hex: '#9ca0a8' },
  silver: { hex: '#c2c6ce', isLight: true },
  'light grey': { hex: '#d3d5da', isLight: true },
  'light gray': { hex: '#d3d5da', isLight: true },
  ash: { hex: '#c7c9ce', isLight: true },
  white: { hex: '#fbfbf9', isLight: true },
  bianco: { hex: '#fbfbf9', isLight: true },
  'off white': { hex: '#f4f2ec', isLight: true },
  'off-white': { hex: '#f4f2ec', isLight: true },
  chalk: { hex: '#f3f1eb', isLight: true },
  ivory: { hex: '#f4efe2', isLight: true },
  bone: { hex: '#ebe5d8', isLight: true },
  cream: { hex: '#f1e9d8', isLight: true },
  ecru: { hex: '#ede4d2', isLight: true },
  natural: { hex: '#ebe2cf', isLight: true },
  vanilla: { hex: '#f3e9cf', isLight: true },
  oatmeal: { hex: '#ddd2bf', isLight: true },
  champagne: { hex: '#e6d6bc', isLight: true },
  sand: { hex: '#d2c2a7' },
  stone: { hex: '#c5bcb0' },
  beige: { hex: '#cbb99d' },
  'light beige': { hex: '#dfd3be', isLight: true },
  taupe: { hex: '#9e8f7e' },
  khaki: { hex: '#9b8d6f' },
  tan: { hex: '#c29b6c' },
  camel: { hex: '#b88b5a' },
  brown: { hex: '#634432' },
  'dark brown': { hex: '#422c20' },
  espresso: { hex: '#3d281f' },
  chocolate: { hex: '#4f3224' },
  mocha: { hex: '#6f5140' },
  cocoa: { hex: '#5d3e31' },
  olive: { hex: '#5d6647' },
  moss: { hex: '#4e5b3e' },
  fern: { hex: '#4c6d4d' },
  sage: { hex: '#8f9e85' },
  mint: { hex: '#a4d4b4', isLight: true },
  pistachio: { hex: '#b7c998', isLight: true },
  emerald: { hex: '#1e6e4d' },
  forest: { hex: '#2c4738' },
  'dark green': { hex: '#1f3b2c' },
  green: { hex: '#3b744b' },
  teal: { hex: '#266f73' },
  turquoise: { hex: '#38a3a5' },
  navy: { hex: '#1e2c48' },
  midnight: { hex: '#192338' },
  'dark blue': { hex: '#20365c' },
  'dark indigo': { hex: '#223254' },
  indigo: { hex: '#2b3f6b' },
  'dark chambray': { hex: '#415a78' },
  cobalt: { hex: '#2454b5' },
  royal: { hex: '#2550a8' },
  'mid blue': { hex: '#4b74a1' },
  denim: { hex: '#4f739a' },
  blue: { hex: '#3b6ea8' },
  azure: { hex: '#5b9bd5' },
  'sky blue': { hex: '#9fc2e3' },
  'baby blue': { hex: '#b4d2ec', isLight: true },
  'ice blue': { hex: '#cbe0f2', isLight: true },
  'light blue': { hex: '#b7d4ec', isLight: true },
  'blue stripe': { hex: '#8fb7dc', isStriped: true },
  stripe: { hex: '#5d6d82', isStriped: true },
  striped: { hex: '#5d6d82', isStriped: true },
  red: { hex: '#a8222a' },
  crimson: { hex: '#9e1b2a' },
  scarlet: { hex: '#c2272d' },
  'dark red': { hex: '#6f1821' },
  'cherry red': { hex: '#8f1b2b' },
  'sour cherry': { hex: '#7a1728' },
  wine: { hex: '#661a2b' },
  burgundy: { hex: '#5c1626' },
  maroon: { hex: '#5e1a24' },
  blush: { hex: '#e7c6c9', isLight: true },
  rose: { hex: '#cf8c99' },
  pink: { hex: '#dc9fb1' },
  coral: { hex: '#e07a68' },
  peach: { hex: '#f0b89c', isLight: true },
  orange: { hex: '#d46a2c' },
  rust: { hex: '#a44a2a' },
  terracotta: { hex: '#b55a3c' },
  purple: { hex: '#6c498c' },
  violet: { hex: '#6b4796' },
  plum: { hex: '#5a2d57' },
  lilac: { hex: '#c4a6d6', isLight: true },
  lavender: { hex: '#bca8d9', isLight: true },
  amethyst: { hex: '#7d5099' },
  yellow: { hex: '#dfc15a' },
  gold: { hex: '#c7a246' },
  mustard: { hex: '#bf9230' },
  lemon: { hex: '#eee07a', isLight: true },
  butter: { hex: '#ede0a2', isLight: true },
  camo: { hex: '#576044' },
  leopard: { hex: '#9c7848' },
};

export function resolveColorSwatch(rawColor: string): SwatchStyle {
  const clean = rawColor.trim();
  const key = clean.toLowerCase();
  const exact = COLOR_MAP[key];
  if (exact) {
    return { label: clean, ...exact };
  }
  // Prefer longer / more specific color names first (e.g. "dark blue" before "blue")
  const orderedKeys = Object.keys(COLOR_MAP).sort((a, b) => b.length - a.length);
  for (const k of orderedKeys) {
    if (key.includes(k)) {
      return { label: clean, ...COLOR_MAP[k] };
    }
  }
  return { label: clean, hex: '#8f8b82' };
}

/**
 * Returns the verified photo-backed colourways for a product.
 * Whenever official per-colour photos exist in `color_images`, ONLY those
 * photo-backed colourways are returned so every clickable colour circle is
 * guaranteed to swap the product photo accurately.
 */
export function getAvailableColors(
  product: Pick<Product, 'colors' | 'color_images' | 'title' | 'category' | 'fabric'>
): string[] {
  if (product.color_images && Object.keys(product.color_images).length > 0) {
    const seenUrls = new Set<string>();
    const photoBackedKeys: string[] = [];
    for (const key of Object.keys(product.color_images)) {
      const url = product.color_images[key]?.trim();
      if (!url || seenUrls.has(url)) continue;
      seenUrls.add(url);
      photoBackedKeys.push(key);
    }
    if (photoBackedKeys.length > 0) {
      return photoBackedKeys;
    }
  }

  const existing = (product.colors ?? []).map((c) => c.trim()).filter(Boolean);
  if (existing.length > 0) {
    return existing;
  }

  return ['black'];
}

export function resolveActiveColorIndex(
  colors: string[],
  selectedColor?: string | null,
  fallbackImageUrl?: string,
  colorImages?: Record<string, string>
): number {
  const unique = Array.from(new Set(colors.map((c) => c.trim()).filter(Boolean)));
  if (unique.length === 0) return -1;

  if (selectedColor && selectedColor.trim()) {
    const target = selectedColor.trim().toLowerCase();
    const exactIdx = unique.findIndex((c) => c.toLowerCase() === target);
    if (exactIdx !== -1) return exactIdx;
  }

  if (fallbackImageUrl && colorImages) {
    const cleanFallback = fallbackImageUrl.trim();
    const matchIdx = unique.findIndex((c) => {
      const direct = colorImages[c]?.trim();
      if (direct && direct === cleanFallback) return true;
      const entry = Object.entries(colorImages).find(
        ([k]) => k.trim().toLowerCase() === c.toLowerCase()
      );
      return entry?.[1]?.trim() === cleanFallback;
    });
    if (matchIdx !== -1) return matchIdx;
  }

  return 0;
}

export function stepProductColor(
  colors: string[],
  selectedColor: string | null | undefined,
  delta: 1 | -1,
  fallbackImageUrl?: string,
  colorImages?: Record<string, string>
): string | null {
  const unique = Array.from(new Set(colors.map((c) => c.trim()).filter(Boolean)));
  if (unique.length <= 1) return unique[0] ?? null;
  const currentIdx = resolveActiveColorIndex(unique, selectedColor, fallbackImageUrl, colorImages);
  const safeCurrent = currentIdx >= 0 ? currentIdx : 0;
  const nextIdx = (safeCurrent + delta + unique.length) % unique.length;
  return unique[nextIdx];
}

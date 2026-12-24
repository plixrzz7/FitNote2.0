import type { Product } from '../types/fitnote';
import { getAvailableColors } from './colorSwatches';

export type FitCutFilter = '' | 'slim' | 'regular' | 'relaxed';

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[-_/]+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyFitCut(fitLabel: string, title = ''): 'slim' | 'regular' | 'relaxed' {
  const combined = normalizeText(`${fitLabel} ${title}`);
  if (
    /\b(slim|fitted|skinny|second skin|bodycon|body skimming|cropped|baby tee|sculpting|tailored waist|athletic)\b/.test(
      combined
    )
  ) {
    return 'slim';
  }
  if (
    /\b(oversized|relaxed|boxy|loose|wide|baggy|barrel|cocoon|boyfriend|tent|trapeze|draped|parachute)\b/.test(
      combined
    )
  ) {
    return 'relaxed';
  }
  return 'regular';
}

export function matchesFitCutFilter(
  product: Pick<Product, 'fit_label' | 'title'>,
  filter: FitCutFilter
): boolean {
  if (!filter) return true;
  return classifyFitCut(product.fit_label, product.title) === filter;
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'for', 'with', 'in', 'on', 'of', 'to', 'and', 'or', 'that', 'is', 'are',
  'i', 'me', 'my', 'want', 'need', 'looking', 'find', 'show', 'give', 'something', 'anything',
  'like', 'style', 'type', 'kind', 'item', 'items', 'piece', 'pieces', 'clothes', 'clothing',
  'apparel', 'outfit', 'wear', 'wearing', 'fit', 'very', 'super', 'really', 'nice', 'good',
  'cute', 'pretty', 'cool', 'trendy', 'popular', 'best', 'stylish', 'aesthetic', 'modern',
]);

const GENDER_WOMEN_TOKENS = new Set(['woman', 'women', 'womens', 'female', 'girl', 'girls', 'lady', 'ladies', 'her', 'she', 'teen']);
const GENDER_MEN_TOKENS = new Set(['man', 'men', 'mens', 'male', 'guy', 'guys', 'boy', 'boys', 'him']);

const SLEEVELESS_TERMS = [
  'sleeveless', 'tank', 'cami', 'camisole', 'halter', 'tube', 'strapless', 'bandeau',
  'singlet', 'spaghetti', 'vest top', 'corset', 'bralette', 'bustier', 'muscle',
];

const TOKEN_SYNONYMS: Record<string, string[]> = {
  // Tops & T-shirts
  tshirt: ['t shirt', 'tshirt', 'tee', 'top', 'shirt'],
  tee: ['t shirt', 'tshirt', 'tee', 'top', 'shirt'],
  tees: ['t shirt', 'tshirt', 'tee', 'top', 'shirt'],
  top: ['top', 'tee', 'tshirt', 'shirt', 'blouse', 'tank', 'cami', 'crop', 'cropped', 'halter', 'tube', 'corset'],
  tops: ['top', 'tee', 'tshirt', 'shirt', 'blouse', 'tank', 'cami', 'crop', 'cropped', 'halter', 'tube', 'corset'],
  blouse: ['blouse', 'shirt', 'top', 'button up', 'poplin', 'rayon'],
  blouses: ['blouse', 'shirt', 'top', 'button up', 'poplin', 'rayon'],

  // Sleeveless / Tanks / Camis / Strappy
  sleeveless: SLEEVELESS_TERMS,
  tank: SLEEVELESS_TERMS,
  tanks: SLEEVELESS_TERMS,
  tanktop: SLEEVELESS_TERMS,
  cami: SLEEVELESS_TERMS,
  camis: SLEEVELESS_TERMS,
  camisole: SLEEVELESS_TERMS,
  halter: ['halter', 'sleeveless', 'tank', 'cami', 'crop'],
  strapless: ['strapless', 'tube', 'bandeau', 'corset', 'bustier'],
  tube: ['tube', 'bandeau', 'strapless', 'crop', 'tank'],
  bandeau: ['bandeau', 'tube', 'strapless', 'crop'],
  singlet: SLEEVELESS_TERMS,
  spaghetti: ['spaghetti', 'cami', 'camisole', 'slip', 'tank', 'strap'],
  strappy: ['spaghetti', 'cami', 'camisole', 'halter', 'strap', 'tank'],
  corset: ['corset', 'bustier', 'fitted', 'crop', 'tank'],

  // Crop / Baby Tee
  crop: ['crop', 'cropped', 'baby tee', 'micro', 'bralette', 'skylar', 'tube', 'halter'],
  cropped: ['crop', 'cropped', 'baby tee', 'micro', 'bralette', 'skylar', 'tube', 'halter'],
  babytee: ['baby tee', 'crop', 'cropped', 'fitted', 'tee'],
  midriff: ['crop', 'cropped', 'baby tee'],

  // Shirts / Button-ups / Henleys
  shirt: ['shirt', 'tee', 'tshirt', 'top', 'buttonup', 'blouse', 'henley'],
  shirts: ['shirt', 'tee', 'tshirt', 'top', 'buttonup', 'blouse', 'henley'],
  henley: ['henley'],
  henleys: ['henley'],
  buttonup: ['button up', 'button down', 'shirt', 'oxford', 'poplin', 'blouse', 'linen shirt'],
  buttondown: ['button up', 'button down', 'shirt', 'oxford', 'poplin'],
  polo: ['polo', 'collar'],
  longsleeve: ['long sleeve', 'long sleeved', 'henley', 'sweater', 'cardigan', 'hoodie', 'crewneck'],
  shortsleeve: ['short sleeve', 'short sleeved', 'tee', 't shirt', 'polo', 'henley'],

  // Bottoms: Trousers / Jeans / Shorts / Skirts / Sweats
  pants: ['pant', 'trouser', 'chino', 'jean', 'jogger', 'legging', 'sweatpant', 'cargo'],
  pant: ['pant', 'trouser', 'chino', 'jean', 'jogger', 'legging', 'sweatpant', 'cargo'],
  trousers: ['trouser', 'pant', 'chino', 'tailored', 'wide leg'],
  trouser: ['trouser', 'pant', 'chino', 'tailored', 'wide leg'],
  jeans: ['jean', 'denim', 'straight', 'baggy', 'wide'],
  jean: ['jean', 'denim'],
  joggers: ['jogger', 'sweatpant', 'sweat pant', 'track', 'fleece', 'lounge'],
  sweatpants: ['sweatpant', 'sweat pant', 'jogger', 'track', 'fleece', 'lounge'],
  sweatpant: ['sweatpant', 'sweat pant', 'jogger', 'track', 'fleece', 'lounge'],
  sweats: ['sweatpant', 'sweat pant', 'sweatshort', 'sweat short', 'jogger', 'fleece', 'sweatshirt', 'hoodie'],
  sweat: ['sweatpant', 'sweat pant', 'sweatshort', 'sweat short', 'jogger', 'fleece', 'sweatshirt', 'hoodie'],
  sweatshorts: ['sweatshort', 'sweat short', 'fleece short'],
  leggings: ['legging', 'tight', 'sculpt', 'active', 'align'],
  short: ['shorts', 'bermuda', 'jorts'],
  shorts: ['shorts', 'bermuda', 'jorts'],
  jorts: ['jorts', 'jort', 'denim short', 'jean short'],
  jort: ['jorts', 'jort', 'denim short', 'jean short'],
  jeanshorts: ['denim short', 'jean short', 'jorts', 'jort'],
  denimshorts: ['denim short', 'jean short', 'jorts', 'jort'],
  bermudas: ['shorts', 'bermuda'],
  bermuda: ['shorts', 'bermuda'],
  skirt: ['skirt', 'skort', 'miniskirt'],
  skirts: ['skirt', 'skort', 'miniskirt'],
  miniskirt: ['mini skirt', 'skirt', 'micro skirt', 'pleated skirt'],

  // Dresses
  dress: ['dress', 'midi', 'maxi', 'minidress', 'sundress', 'slip', 'romper'],
  dresses: ['dress', 'midi', 'maxi', 'minidress', 'sundress', 'slip', 'romper'],
  sundress: ['dress', 'floral', 'cotton dress', 'linen dress', 'mini dress', 'midi dress'],
  gown: ['dress', 'maxi', 'satin', 'slip'],

  // Outerwear & Knitwear
  hoodie: ['hoodie', 'zip hoodie', 'pullover', 'fleece', 'sweatshirt'],
  hoodies: ['hoodie', 'zip hoodie', 'pullover', 'fleece', 'sweatshirt'],
  hoody: ['hoodie', 'zip hoodie', 'pullover', 'fleece', 'sweatshirt'],
  sweatshirt: ['sweatshirt', 'crewneck', 'hoodie', 'pullover', 'fleece'],
  sweater: ['sweater', 'knit', 'merino', 'cardigan', 'pullover', 'jumper'],
  jumper: ['jumper', 'sweater', 'knit', 'pullover', 'cardigan'],
  cardigan: ['cardigan', 'knit', 'bolero', 'shrug', 'sweater'],
  jacket: ['jacket', 'blazer', 'parka', 'windbreaker', 'overshirt', 'trucker', 'bomber', 'zip', 'coat'],
  jackets: ['jacket', 'blazer', 'parka', 'windbreaker', 'overshirt', 'trucker', 'bomber', 'zip', 'coat'],
  coat: ['coat', 'jacket', 'parka', 'trench', 'blazer'],
  blazer: ['blazer', 'double breasted', 'tailored jacket', 'jacket'],

  // Fit & Cut
  fitted: ['fitted', 'slim', 'body skimming', 'second skin', 'cropped', 'sculpt', 'bodycon'],
  tight: ['fitted', 'slim', 'bodycon', 'sculpt', 'second skin', 'ribbed'],
  slim: ['slim', 'fitted', 'skinny'],
  oversized: ['oversized', 'boxy', 'loose', 'relaxed', 'baggy'],
  baggy: ['oversized', 'relaxed', 'wide', 'baggy', 'loose'],
  loose: ['loose', 'relaxed', 'oversized', 'boxy', 'wide'],
  comfy: ['relaxed', 'oversized', 'soft', 'fleece', 'cotton', 'sweatpant', 'hoodie', 'lounge', 'jersey'],
  comfortable: ['relaxed', 'soft', 'fleece', 'cotton', 'jersey', 'stretch', 'lounge'],

  // Occasion / Vibe / Season / Pattern
  summer: ['linen', 'tank', 'cami', 'shorts', 'crop', 'sleeveless', 'cotton', 'mini', 'resort', 'dress'],
  beach: ['linen', 'tank', 'cami', 'shorts', 'crop', 'resort', 'crochet', 'sundress', 'dress'],
  vacation: ['linen', 'resort', 'dress', 'shorts', 'cami', 'tank', 'crop'],
  winter: ['hoodie', 'fleece', 'jacket', 'coat', 'knit', 'sweater', 'cardigan', 'wool', 'parka'],
  cold: ['hoodie', 'fleece', 'jacket', 'coat', 'knit', 'sweater', 'cardigan', 'wool'],
  warm: ['hoodie', 'fleece', 'jacket', 'knit', 'sweater', 'cardigan', 'wool'],
  cozy: ['hoodie', 'fleece', 'knit', 'sweater', 'cardigan', 'sweatpant', 'soft', 'lounge'],
  office: ['blouse', 'blazer', 'trouser', 'poplin', 'oxford', 'tailored', 'chino', 'shirt', 'midi'],
  work: ['blouse', 'blazer', 'trouser', 'poplin', 'oxford', 'tailored', 'chino', 'shirt', 'midi'],
  formal: ['blazer', 'tailored', 'trouser', 'dress', 'satin', 'blouse', 'oxford', 'poplin'],
  smart: ['blazer', 'tailored', 'trouser', 'poplin', 'oxford', 'polo', 'chino', 'blouse'],
  party: ['mini dress', 'satin', 'corset', 'lace', 'halter', 'bodycon', 'one shoulder', 'oh polly', 'white fox'],
  date: ['dress', 'satin', 'lace', 'corset', 'cami', 'blouse', 'skirt', 'off shoulder'],
  goingout: ['mini dress', 'corset', 'halter', 'lace', 'satin', 'tube', 'crop', 'white fox', 'oh polly', 'edikted'],
  gym: ['training', 'running', 'dri fit', 'active', 'fitness', 'athletic', 'sports', 'nike', 'alo', 'outdoor voices'],
  workout: ['training', 'running', 'dri fit', 'active', 'fitness', 'athletic', 'sports', 'nike', 'alo'],
  sport: ['training', 'running', 'dri fit', 'active', 'fitness', 'athletic', 'sports', 'nike'],
  sports: ['training', 'running', 'dri fit', 'active', 'fitness', 'athletic', 'sports', 'nike'],
  athletic: ['training', 'running', 'dri fit', 'active', 'fitness', 'athletic', 'sports'],
  yoga: ['alo', 'legging', 'sculpt', 'active', 'tank', 'bra', 'outdoor voices'],
  lounge: ['sweatpant', 'jogger', 'hoodie', 'fleece', 'relaxed', 'soft', 'tee', 'short'],
  casual: ['tee', 't shirt', 'hoodie', 'jeans', 'shorts', 'cotton', 'relaxed', 'tank', 'crop'],
  streetwear: ['oversized', 'baggy', 'boxy', 'graphic', 'hoodie', 'cargo', 'jorts', 'stussy', 'aelfric', 'edikted', 'represent', 'fear of god', 'youngla', 'skylar'],
  y2k: ['crop', 'baby tee', 'micro', 'jorts', 'cargo', 'lace', 'low', 'edikted', 'subdued', 'white fox', 'brandy melville'],
  graphic: ['graphic', 'printed', 'print', 'logo', 'embroidered', 'star', 'floral'],
  printed: ['printed', 'print', 'graphic', 'floral', 'striped', 'plaid', 'polka', 'camo'],
  striped: ['striped', 'stripe', 'pinstripe'],
  floral: ['floral', 'flower', 'ditsy', 'botanical'],

  // Color aliases
  gray: ['grey', 'gray', 'charcoal', 'marl', 'slate', 'heather'],
  grey: ['grey', 'gray', 'charcoal', 'marl', 'slate', 'heather'],
  navy: ['navy', 'dark blue', 'midnight'],
  cream: ['cream', 'ivory', 'ecru', 'off white', 'natural', 'oat', 'beige'],
  ivory: ['ivory', 'cream', 'ecru', 'off white', 'white'],
  beige: ['beige', 'sand', 'tan', 'khaki', 'stone', 'ecru', 'oat', 'greige', 'cream'],
  brown: ['brown', 'chocolate', 'espresso', 'coffee', 'mocha', 'oak', 'mole'],
  pink: ['pink', 'blush', 'rose', 'bubblegum', 'mauve'],
  red: ['red', 'burgundy', 'maroon', 'crimson', 'wine', 'cherry'],
  burgundy: ['burgundy', 'maroon', 'wine', 'dark red'],
  green: ['green', 'olive', 'sage', 'khaki', 'forest', 'emerald', 'mint', 'moss'],
  blue: ['blue', 'navy', 'denim', 'indigo', 'cobalt', 'sky', 'turquoise'],

  // Gender
  mens: ['men', 'unisex'],
  men: ['men', 'unisex'],
  man: ['men', 'unisex'],
  male: ['men', 'unisex'],
  guy: ['men', 'unisex'],
  guys: ['men', 'unisex'],
  boy: ['men', 'unisex'],
  boys: ['men', 'unisex'],
  womens: ['women', 'unisex'],
  women: ['women', 'unisex'],
  woman: ['women', 'unisex'],
  female: ['women', 'unisex'],
  girl: ['women', 'unisex'],
  girls: ['women', 'unisex'],
  lady: ['women', 'unisex'],
  ladies: ['women', 'unisex'],
  teen: ['women', 'unisex', 'subdued', 'brandy melville', 'white fox', 'edikted', 'skylar'],
};

function isEditDistanceOne(a: string, b: string): boolean {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (a === b) return true;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      diffs++;
      if (diffs > 1) return false;
      if (la > lb) i++;
      else if (lb > la) j++;
      else {
        i++;
        j++;
      }
    }
  }
  return diffs + (la - i) + (lb - j) <= 1;
}

const SYNONYM_KEYS = Object.keys(TOKEN_SYNONYMS);

function resolveSynonyms(token: string): string[] | null {
  if (TOKEN_SYNONYMS[token]) return TOKEN_SYNONYMS[token];
  if (token.length >= 5) {
    const fuzzyKey = SYNONYM_KEYS.find((k) => k.length >= 5 && isEditDistanceOne(token, k));
    if (fuzzyKey) return TOKEN_SYNONYMS[fuzzyKey];
  }
  return null;
}

function prepareQueryTokens(rawQuery: string): {
  tokens: string[];
  wantsFitOnly: boolean;
  priceIntent: 'cheap' | 'premium' | null;
  genderIntent: 'Women' | 'Men' | null;
} {
  const normalizedQuery = normalizeText(rawQuery);
  if (!normalizedQuery) {
    return { tokens: [], wantsFitOnly: false, priceIntent: null, genderIntent: null };
  }

  const preparedQuery = normalizedQuery
    .replace(/\bt shirt\b/g, 'tshirt')
    .replace(/\bt shirts\b/g, 'tshirt')
    .replace(/\bbutton up\b/g, 'buttonup')
    .replace(/\bbutton ups\b/g, 'buttonup')
    .replace(/\bbutton down\b/g, 'buttondown')
    .replace(/\btank top\b/g, 'tanktop')
    .replace(/\btank tops\b/g, 'tanktop')
    .replace(/\bbaby tee\b/g, 'babytee')
    .replace(/\bbaby tees\b/g, 'babytee')
    .replace(/\blong sleeve\b/g, 'longsleeve')
    .replace(/\blong sleeved\b/g, 'longsleeve')
    .replace(/\bshort sleeve\b/g, 'shortsleeve')
    .replace(/\bshort sleeved\b/g, 'shortsleeve')
    .replace(/\bmini skirt\b/g, 'miniskirt')
    .replace(/\bjean shorts\b/g, 'jeanshorts')
    .replace(/\bjeans shorts\b/g, 'jeanshorts')
    .replace(/\bdenim shorts\b/g, 'denimshorts')
    .replace(/\bgoing out\b/g, 'goingout');

  const rawTokens = preparedQuery.split(' ').filter((t) => t.length > 0);
  const wantsFitOnly = rawTokens.every((t) => t === 'fit' || STOP_WORDS.has(t)) && preparedQuery.includes('fit');

  let priceIntent: 'cheap' | 'premium' | null = null;
  let genderIntent: 'Women' | 'Men' | null = null;
  const tokens: string[] = [];

  for (const t of rawTokens) {
    if (t === 'cheap' || t === 'budget' || t === 'affordable' || t === 'inexpensive') {
      priceIntent = 'cheap';
      continue;
    }
    if (t === 'premium' || t === 'luxury' || t === 'expensive') {
      priceIntent = 'premium';
      continue;
    }
    if (GENDER_WOMEN_TOKENS.has(t)) {
      genderIntent = 'Women';
      tokens.push(t);
      continue;
    }
    if (GENDER_MEN_TOKENS.has(t)) {
      genderIntent = 'Men';
      tokens.push(t);
      continue;
    }
    if (STOP_WORDS.has(t)) continue;
    tokens.push(t);
  }

  return { tokens, wantsFitOnly, priceIntent, genderIntent };
}

function matchSingleTokenScore(
  token: string,
  brandNorm: string,
  titleNorm: string,
  categoryNorm: string,
  haystack: string,
  haystackWords: string[]
): number {
  const candidates = resolveSynonyms(token);

  if (candidates) {
    let best = 0;
    for (const syn of candidates) {
      if (syn === 'shorts') {
        const paddedTitle = ` ${titleNorm} `;
        if (
          categoryNorm.includes('short') ||
          paddedTitle.includes(' shorts ') ||
          paddedTitle.includes(' bermuda ') ||
          paddedTitle.includes(' jorts ')
        ) {
          best = Math.max(best, 14);
        }
        continue;
      }
      if (titleNorm.includes(syn)) best = Math.max(best, 14);
      else if (brandNorm.includes(syn)) best = Math.max(best, 13);
      else if (categoryNorm.includes(syn)) best = Math.max(best, 12);
      else if (haystack.includes(syn)) best = Math.max(best, 8);
    }
    return best;
  }

  // Direct substring & singular/plural checks
  if (titleNorm.includes(token)) return 16;
  if (brandNorm.includes(token)) return 15;
  if (categoryNorm.includes(token)) return 12;
  if (haystack.includes(token)) return 9;

  if (token.length > 3 && token.endsWith('s')) {
    const singular = token.slice(0, -1);
    if (titleNorm.includes(singular)) return 14;
    if (brandNorm.includes(singular)) return 13;
    if (haystack.includes(singular)) return 8;
  }

  // Lightweight typo tolerance against product words (tokens >= 5 chars)
  if (token.length >= 5) {
    if (haystackWords.some((w) => w.length >= 5 && isEditDistanceOne(token, w))) {
      return 7;
    }
  }

  return 0;
}

export interface ScoredSearchResult<T> {
  items: T[];
  isClosestMatch: boolean;
}

/**
 * Smart semantic + fuzzy + relevance-ranked apparel search.
 * - Matches exact & synonym intents (e.g. "sleeveless woman top" -> Women's tank/cami/halter/tube tops)
 * - Strips conversational filler words ("looking for a cute sleeveless woman top")
 * - Ranks strongest title/category/brand matches first
 * - Automatically falls back to closest relevant matches if no product satisfies 100% of every descriptor,
 *   while still respecting explicit gender & price bounds.
 */
export function searchCatalogProducts<T extends { product: Product; brandName: string }>(
  entries: T[],
  rawQuery: string
): ScoredSearchResult<T> {
  const normalizedQuery = normalizeText(rawQuery);
  if (!normalizedQuery) return { items: entries, isClosestMatch: false };

  const { tokens, wantsFitOnly, priceIntent, genderIntent } = prepareQueryTokens(rawQuery);

  if (wantsFitOnly) {
    const items = entries.filter(({ product, brandName }) => {
      const hay = ` ${normalizeText(`${product.title} ${brandName} ${product.fit_label} ${product.description}`)} `;
      return hay.includes(' fit ');
    });
    return { items, isClosestMatch: false };
  }

  // If the user only typed filler words (e.g. "cute outfit"), return all scoped items gracefully
  if (tokens.length === 0 && !priceIntent) {
    return { items: entries, isClosestMatch: false };
  }

  const exactMatches: Array<{ entry: T; score: number }> = [];
  const partialMatches: Array<{ entry: T; score: number; matchedCount: number }> = [];

  for (const entry of entries) {
    const { product, brandName } = entry;

    if (priceIntent === 'cheap' && !(product.price !== null && product.price <= 35)) {
      continue;
    }
    if (priceIntent === 'premium' && !(product.price !== null && product.price >= 140)) {
      continue;
    }

    const brandNorm = normalizeText(brandName);
    const titleNorm = normalizeText(product.title);
    const categoryNorm = normalizeText(product.category);
    const genderNorm = normalizeText(product.gender_context ?? 'unisex');
    const colors = getAvailableColors(product).join(' ');
    const haystack = normalizeText(
      `${product.title} ${brandName} ${product.category} ${product.gender_context ?? ''} ${product.fit_label} ${product.fabric} ${product.description} ${colors} ${product.external_product_id}`
    );
    const haystackWords = haystack.split(' ');

    // Strict gender check when the user explicitly wrote "woman"/"girl" or "man"/"guy"
    if (genderIntent === 'Women' && genderNorm === 'men') continue;
    if (genderIntent === 'Men' && genderNorm === 'women') continue;

    if (tokens.length === 0) {
      exactMatches.push({ entry, score: 10 });
      continue;
    }

    let totalScore = 0;
    let matchedCount = 0;

    // Bonus for full phrase match in title or brand+title
    if (`${brandNorm} ${titleNorm}`.includes(normalizedQuery)) {
      totalScore += 30;
    }

    for (const token of tokens) {
      const s = matchSingleTokenScore(
        token,
        brandNorm,
        titleNorm,
        categoryNorm,
        haystack,
        haystackWords
      );
      if (s > 0) {
        matchedCount++;
        totalScore += s;
      }
    }

    if (matchedCount === tokens.length) {
      exactMatches.push({ entry, score: totalScore });
    } else if (matchedCount > 0) {
      // Favor matching non-gender core garment tokens in partial fallback
      const nonGenderTokens = tokens.filter(
        (t) => !GENDER_WOMEN_TOKENS.has(t) && !GENDER_MEN_TOKENS.has(t)
      );
      let coreMatched = 0;
      for (const t of nonGenderTokens) {
        if (matchSingleTokenScore(t, brandNorm, titleNorm, categoryNorm, haystack, haystackWords) > 0) {
          coreMatched++;
        }
      }
      if (nonGenderTokens.length === 0 || coreMatched > 0) {
        partialMatches.push({
          entry,
          score: totalScore + coreMatched * 12,
          matchedCount: matchedCount + coreMatched,
        });
      }
    }
  }

  if (exactMatches.length > 0) {
    exactMatches.sort((a, b) => b.score - a.score);
    return { items: exactMatches.map((m) => m.entry), isClosestMatch: false };
  }

  if (partialMatches.length > 0) {
    partialMatches.sort((a, b) => b.matchedCount - a.matchedCount || b.score - a.score);
    return { items: partialMatches.slice(0, 36).map((m) => m.entry), isClosestMatch: true };
  }

  // Last-resort graceful fallback: if gender matched items exist, return top featured items for that gender
  const fallbackPool = entries.filter(({ product }) => {
    const g = normalizeText(product.gender_context ?? 'unisex');
    if (genderIntent === 'Women' && g === 'men') return false;
    if (genderIntent === 'Men' && g === 'women') return false;
    if (priceIntent === 'cheap' && !(product.price !== null && product.price <= 35)) return false;
    if (priceIntent === 'premium' && !(product.price !== null && product.price >= 140)) return false;
    return true;
  });

  return { items: fallbackPool.slice(0, 24), isClosestMatch: true };
}

/**
 * Multi-word token-aware apparel matcher (strict all-token mode, used for exact filtering & unit tests).
 */
export function matchesCatalogQuery(
  product: Product,
  brandName: string,
  rawQuery: string
): boolean {
  const normalizedQuery = normalizeText(rawQuery);
  if (!normalizedQuery) return true;

  const { tokens, wantsFitOnly, priceIntent, genderIntent } = prepareQueryTokens(rawQuery);

  if (priceIntent === 'cheap' && !(product.price !== null && product.price <= 35)) return false;
  if (priceIntent === 'premium' && !(product.price !== null && product.price >= 140)) return false;

  const genderNorm = normalizeText(product.gender_context ?? 'unisex');
  if (genderIntent === 'Women' && genderNorm === 'men') return false;
  if (genderIntent === 'Men' && genderNorm === 'women') return false;

  const brandNorm = normalizeText(brandName);
  const titleNorm = normalizeText(product.title);
  const categoryNorm = normalizeText(product.category);
  const colors = getAvailableColors(product).join(' ');
  const haystack = normalizeText(
    `${product.title} ${brandName} ${product.category} ${product.gender_context ?? ''} ${product.fit_label} ${product.fabric} ${product.description} ${colors} ${product.external_product_id}`
  );

  if (wantsFitOnly) {
    return ` ${haystack} `.includes(' fit ');
  }

  const haystackWords = haystack.split(' ');
  return tokens.every(
    (token) =>
      matchSingleTokenScore(token, brandNorm, titleNorm, categoryNorm, haystack, haystackWords) > 0
  );
}

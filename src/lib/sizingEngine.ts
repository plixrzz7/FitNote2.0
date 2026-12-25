import type {
  BodyComparisonOutcome,
  BodyComparisonRow,
  ChartComparisonRow,
  ComparisonOutcome,
  FitProfile,
  Measurement,
  MeasurementUnit,
  Product,
  PublicSizingStatus,
  SizeChart,
  VerificationStatus,
} from '../types/fitnote';

const INCH_TO_CM = 2.54;

export const VERIFIED_STATUSES: ReadonlySet<VerificationStatus> = new Set([
  'verified_official',
  'retailer_supplied',
  'licensed',
]);

export type SizingCoverageType = 'product_garment' | 'brand_chart' | 'guide_only' | 'none';

export interface ResolvedProductCharts {
  productGarmentChart?: SizeChart;
  brandChart?: SizeChart;
  bodyChart?: SizeChart;
  flatChart?: SizeChart;
  primaryChart?: SizeChart;
  coverageType: SizingCoverageType;
}

/**
 * Normalizes a raw measurement to centimetres while preserving precision to 0.1 cm.
 */
export function convertToCm(rawValue: number, rawUnit: MeasurementUnit): number {
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    throw new Error(`Invalid measurement value: ${rawValue}`);
  }
  const cm = rawUnit === 'in' ? rawValue * INCH_TO_CM : rawValue;
  return Math.round(cm * 10) / 10;
}

/**
 * Validates and sanitizes external retailer URLs so unsafe schemes (javascript:, data:, etc.)
 * can never be rendered as clickable links.
 */
export function sanitizeRetailerUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Cleans fabric composition spacing glitches such as "95%Cotton,5%Elastane" -> "95% Cotton, 5% Elastane".
 */
export function cleanFabricText(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'Fabric details not listed';
  return raw
    .replace(/(\d+%)\s*([A-Za-z])/g, '$1 $2')
    .replace(/,\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const SGD_EXCHANGE_RATES: Record<string, number> = {
  SGD: 1,
  USD: 1.34,
  EUR: 1.45,
  GBP: 1.7,
  AUD: 0.88,
  CAD: 0.96,
  MYR: 0.303,
};

export type DisplayCurrencyCode = 'SGD' | 'USD' | 'MYR' | 'AUD';

export const DISPLAY_CURRENCY_OPTIONS: ReadonlyArray<{
  code: DisplayCurrencyCode;
  label: string;
  symbol: string;
  name: string;
}> = [
  { code: 'SGD', label: 'SGD', symbol: 'S$', name: 'Singapore Dollars (SGD)' },
  { code: 'USD', label: 'USD', symbol: 'US$', name: 'US Dollars (USD)' },
  { code: 'MYR', label: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit (MYR)' },
  { code: 'AUD', label: 'AUD', symbol: 'A$', name: 'Australian Dollars (AUD)' },
];

const DISPLAY_CURRENCY_META = new Map(
  DISPLAY_CURRENCY_OPTIONS.map((opt) => [opt.code, opt])
);

export function getCurrencyDisplayName(code: DisplayCurrencyCode): string {
  return DISPLAY_CURRENCY_META.get(code)?.name ?? 'Singapore Dollars (SGD)';
}

/**
 * Converts a product price from its source storefront currency into Singapore Dollars (SGD).
 */
export function convertPriceToSgd(
  price: number | null | undefined,
  currency?: string | null
): number | null {
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return null;
  }
  const code = (currency ?? 'SGD').trim().toUpperCase();
  const rate = SGD_EXCHANGE_RATES[code] ?? 1;
  return Math.round(price * rate * 100) / 100;
}

/**
 * Converts a product price from its source storefront currency into the selected display currency.
 */
export function convertPriceToCurrency(
  price: number | null | undefined,
  sourceCurrency?: string | null,
  targetCurrency: DisplayCurrencyCode = 'SGD'
): number | null {
  const sgdPrice = convertPriceToSgd(price, sourceCurrency);
  if (sgdPrice === null) {
    return null;
  }
  if (targetCurrency === 'SGD') {
    return sgdPrice;
  }
  const targetRateInSgd = SGD_EXCHANGE_RATES[targetCurrency] ?? 1;
  return Math.round((sgdPrice / targetRateInSgd) * 100) / 100;
}

/**
 * Formats a product price in the chosen display currency (defaults to SGD).
 */
export function formatProductPrice(
  price: number | null | undefined,
  currency?: string | null,
  fallback = 'Check retailer',
  displayCurrency: DisplayCurrencyCode = 'SGD'
): string {
  const converted = convertPriceToCurrency(price, currency, displayCurrency);
  if (converted === null) {
    return fallback;
  }
  const symbol = DISPLAY_CURRENCY_META.get(displayCurrency)?.symbol ?? 'S$';
  return `${symbol}${converted.toFixed(2)}`;
}

export function isVerifiedChart(chart?: SizeChart | null): boolean {
  if (!chart) return false;
  return VERIFIED_STATUSES.has(chart.verification_status);
}

function normalizeGender(g?: string): 'women' | 'men' | 'unisex' {
  const s = (g ?? '').trim().toLowerCase();
  if (s === 'men' || s === 'mens' || s === "men's") return 'men';
  if (s === 'unisex') return 'unisex';
  return 'women';
}

function brandChartMatchesProduct(chart: SizeChart, product: Product): boolean {
  if (chart.product_id) return false;
  // Allow Cotton On Body products to inherit Cotton On official women's body chart when brand matches
  const sameBrand =
    chart.brand_id === product.brand_id ||
    (product.brand_id === 'brand_cotton_on_body' && chart.brand_id === 'brand_cotton_on');
  if (!sameBrand) return false;

  if (chart.applicable_categories && chart.applicable_categories.length > 0) {
    const catMatch = chart.applicable_categories.some(
      (c) => c.toLowerCase() === product.category.toLowerCase()
    );
    if (!catMatch) return false;
  }

  if (chart.gender_context) {
    const chartG = normalizeGender(chart.gender_context);
    const prodG = normalizeGender(product.gender_context);
    if (chartG !== 'unisex' && prodG !== 'unisex' && chartG !== prodG) {
      return false;
    }
    // For unisex items, prefer Men/Unisex block on Uniqlo/MUJI, or Women/Unisex on BTV
    if (prodG === 'unisex' && chartG === 'women' && product.brand_id === 'brand_uniqlo') {
      return false;
    }
    if (prodG === 'unisex' && chartG === 'men' && product.brand_id === 'brand_btv') {
      return false;
    }
  }

  return true;
}

/**
 * Resolves all verified charts that apply to a given product:
 * - Item-specific garment chart (highest precision for flat-lay comparison)
 * - Official brand body / reference chart (matched by brand, gender, and category)
 */
export function resolveChartsForProduct(
  product: Product,
  charts: SizeChart[],
  measurements: Measurement[]
): ResolvedProductCharts {
  const chartHasData = (c: SizeChart) =>
    isVerifiedChart(c) && measurements.some((m) => m.chart_id === c.chart_id);

  const directCharts = charts.filter((c) => c.product_id === product.product_id && chartHasData(c));
  const productGarmentChart = directCharts.find((c) => c.measurement_type !== 'body');
  const directBodyChart = directCharts.find((c) => c.measurement_type === 'body');

  const matchingBrandCharts = charts.filter(
    (c) => brandChartMatchesProduct(c, product) && chartHasData(c)
  );
  // Prefer category-specific brand charts over generic brand charts
  matchingBrandCharts.sort((a, b) => {
    const aSpec = a.applicable_categories?.length ?? 99;
    const bSpec = b.applicable_categories?.length ?? 99;
    return aSpec - bSpec;
  });

  const brandBodyChart = matchingBrandCharts.find((c) => c.measurement_type === 'body');
  const brandFlatChart = matchingBrandCharts.find((c) => c.measurement_type !== 'body');
  const brandChart = brandBodyChart ?? brandFlatChart;

  const bodyChart = directBodyChart ?? brandBodyChart;
  const flatChart = productGarmentChart ?? brandFlatChart;
  const primaryChart = productGarmentChart ?? directBodyChart ?? brandChart;

  let coverageType: SizingCoverageType = 'none';
  if (productGarmentChart || directBodyChart) {
    coverageType = 'product_garment';
  } else if (brandChart) {
    coverageType = 'brand_chart';
  } else if (sanitizeRetailerUrl(product.size_guide_url)) {
    coverageType = 'guide_only';
  }

  return {
    productGarmentChart,
    brandChart,
    bodyChart,
    flatChart,
    primaryChart,
    coverageType,
  };
}

/**
 * Determines the honest public sizing status for a product based strictly on
 * verified, non-stale charts (item-specific or brand-level) and valid retailer size-guide links.
 */
export function getPublicSizingStatus(
  product: Product,
  charts: SizeChart[],
  measurements: Measurement[]
): PublicSizingStatus {
  const resolved = resolveChartsForProduct(product, charts, measurements);
  if (resolved.coverageType === 'product_garment' || resolved.coverageType === 'brand_chart') {
    return 'verified_official';
  }
  if (resolved.coverageType === 'guide_only') return 'chart_link_only';
  return 'no_chart';
}

/**
 * Deterministic flat-lay garment width comparison.
 * Never silently compares unlike measurement types:
 * - flat_lay: direct like-for-like comparison.
 * - finished_garment: allowed ONLY when chart explicitly documents `half_circumference_flat_approx`
 *   and always includes an explicit approximation disclosure.
 * - body: abstains and explains why.
 */
export function compareFlatGarmentWidth(
  chart: SizeChart,
  allMeasurements: Measurement[],
  referenceFlatWidthCm: number | null
): ComparisonOutcome {
  const chartMeasurements = allMeasurements.filter((m) => m.chart_id === chart.chart_id);
  const isDemo = chart.data_origin === 'synthetic_demo';

  const baseLimitations: string[] = [
    'Garment measurements do not guarantee comfort across shoulder slope, fabric drape, or personal ease preference.',
    'Always confirm live sizing and stock on the official retailer product page before ordering.',
  ];
  if (isDemo) {
    baseLimitations.unshift(
      'Synthetic demo data: measurements shown here are sample placeholders for testing, not live official retailer charts.'
    );
  }

  // 1. Refuse unverified or stale charts
  if (!isVerifiedChart(chart)) {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      abstention_reason: `Chart status is "${chart.verification_status}". APTUM only runs comparisons on verified, non-stale charts.`,
      limitations: baseLimitations,
      rows: [],
    };
  }

  // 2. Never silently conflate body measurements with flat-lay garment width
  if (chart.measurement_type === 'body') {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      abstention_reason:
        'Measurement-type mismatch: this chart records body measurements rather than flat-lay or finished-garment dimensions. Use your Body Fit Profile instead so APTUM never guesses garment ease.',
      limitations: baseLimitations,
      rows: [],
    };
  }

  // 3. Finished garment circumference requires explicit documented conversion rule
  let divideByTwo = false;
  let approximationDisclosure: string | undefined;
  if (chart.measurement_type === 'finished_garment') {
    if (chart.conversion_rule !== 'half_circumference_flat_approx') {
      return {
        status: 'abstained',
        chart_id: chart.chart_id,
        product_id: chart.product_id,
        source_url: chart.source_url,
        source_checked_at: chart.source_checked_at,
        verification_status: chart.verification_status,
        measurement_type: chart.measurement_type,
        is_synthetic_demo: isDemo,
        abstention_reason:
          'This finished-garment chart has no approved flat-width conversion rule documented. APTUM abstains to avoid silent unit/type assumptions.',
        limitations: baseLimitations,
        rows: [],
      };
    }
    divideByTwo = true;
    approximationDisclosure =
      'Approximate conversion: published finished-garment bust/chest circumference is divided by 2 for a flat-width comparison. This is not a body-to-garment fit prediction.';
  }

  // 4. Group measurements by exact size_label preserving insertion order
  const sizeOrder: string[] = [];
  const bySize = new Map<string, Measurement[]>();
  for (const m of chartMeasurements) {
    if (!bySize.has(m.size_label)) {
      sizeOrder.push(m.size_label);
      bySize.set(m.size_label, []);
    }
    bySize.get(m.size_label)!.push(m);
  }

  const primaryNames = new Set([
    'chest_width',
    'flat_chest_width',
    'body_width',
    'bust_circumference',
    'chest_circumference',
    'garment_bust',
  ]);

  const rows: ChartComparisonRow[] = [];
  for (const sizeLabel of sizeOrder) {
    const items = bySize.get(sizeLabel) ?? [];
    const primary = items.find((m) => primaryNames.has(m.measurement_name));
    if (!primary) continue;

    const comparableFlatCm = divideByTwo
      ? Math.round((primary.normalized_cm / 2) * 10) / 10
      : primary.normalized_cm;

    const secondaryMetrics: Record<string, string> = {};
    for (const m of items) {
      if (m.measurement_id === primary.measurement_id) continue;
      secondaryMetrics[formatMeasurementLabel(m.measurement_name)] = `${m.normalized_cm.toFixed(1)} cm`;
    }

    const delta =
      referenceFlatWidthCm !== null && Number.isFinite(referenceFlatWidthCm)
        ? Math.round((comparableFlatCm - referenceFlatWidthCm) * 10) / 10
        : null;

    rows.push({
      size_label: sizeLabel,
      primary_measurement_name: formatMeasurementLabel(primary.measurement_name),
      raw_value: primary.raw_value,
      raw_unit: primary.raw_unit,
      normalized_cm: primary.normalized_cm,
      comparable_flat_cm: comparableFlatCm,
      delta_cm: delta,
      secondary_metrics: secondaryMetrics,
    });
  }

  if (rows.length === 0) {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      abstention_reason: 'No compatible chest or body-width measurements exist on this chart.',
      limitations: baseLimitations,
      rows: [],
    };
  }

  if (referenceFlatWidthCm === null || !Number.isFinite(referenceFlatWidthCm)) {
    return {
      status: 'chart_ready_awaiting_input',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      approximation_disclosure: approximationDisclosure,
      limitations: baseLimitations,
      rows,
    };
  }

  if (referenceFlatWidthCm < 20 || referenceFlatWidthCm > 100) {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      approximation_disclosure: approximationDisclosure,
      abstention_reason:
        'Flat chest width should be between 20 cm and 100 cm. Measure armpit-to-armpit on a garment laid flat, not full circumference.',
      limitations: baseLimitations,
      rows,
    };
  }

  // Pick closest absolute delta
  let closest = rows[0];
  for (const row of rows) {
    if (
      row.delta_cm !== null &&
      closest.delta_cm !== null &&
      Math.abs(row.delta_cm) < Math.abs(closest.delta_cm)
    ) {
      closest = row;
    }
  }

  const absDiff = Math.abs(closest.delta_cm ?? 0);
  if (absDiff > 6.5) {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      product_id: chart.product_id,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      measurement_type: chart.measurement_type,
      is_synthetic_demo: isDemo,
      approximation_disclosure: approximationDisclosure,
      abstention_reason: `Your garment width (${referenceFlatWidthCm.toFixed(1)} cm) falls outside this chart's closest size (${closest.size_label} at ${closest.comparable_flat_cm.toFixed(1)} cm, a ${absDiff.toFixed(1)} cm gap). APTUM abstains rather than forcing a poor match.`,
      limitations: baseLimitations,
      rows,
    };
  }

  const deltaVal = closest.delta_cm ?? 0;
  let fitNote = `Closest flat-width match to your ${referenceFlatWidthCm.toFixed(1)} cm reference garment.`;
  if (Math.abs(deltaVal) <= 0.8) {
    fitNote = `Nearly identical width (${deltaVal >= 0 ? '+' : ''}${deltaVal.toFixed(1)} cm) to your reference garment.`;
  } else if (deltaVal > 0) {
    fitNote = `${deltaVal.toFixed(1)} cm wider across the chest than your reference garment.`;
  } else {
    fitNote = `${Math.abs(deltaVal).toFixed(1)} cm narrower across the chest than your reference garment.`;
  }

  return {
    status: 'matched',
    chart_id: chart.chart_id,
    product_id: chart.product_id,
    source_url: chart.source_url,
    source_checked_at: chart.source_checked_at,
    verification_status: chart.verification_status,
    measurement_type: chart.measurement_type,
    is_synthetic_demo: isDemo,
    approximation_disclosure: approximationDisclosure,
    closest_size: closest.size_label,
    closest_delta_cm: deltaVal,
    fit_note: fitNote,
    limitations: baseLimitations,
    rows,
  };
}

function getCategoryAxisWeights(category?: string): Record<'chest' | 'waist' | 'hips', number> {
  const c = (category ?? '').toLowerCase();
  if (
    c.includes('trouser') ||
    c.includes('pant') ||
    c.includes('jean') ||
    c.includes('skirt') ||
    c.includes('short')
  ) {
    return { chest: 0, waist: 0.65, hips: 0.35 };
  }
  if (c.includes('dress')) {
    return { chest: 0.4, waist: 0.35, hips: 0.25 };
  }
  // Tops, Button-ups, Outerwear
  return { chest: 0.75, waist: 0.25, hips: 0 };
}

function getPreferenceOffsetCm(preference: FitProfile['preference']): number {
  switch (preference) {
    case 'fitted':
      return -1.0;
    case 'regular':
      return 0;
    case 'relaxed':
      return 1.5;
    case 'oversized':
      return 3.0;
  }
}

/**
 * Parses official chart range strings such as "80–88 cm" or "78-82.5 cm" into [min, max].
 */
function parseNumericRangeCm(rangeText?: string): [number, number] | null {
  if (!rangeText) return null;
  const match = rangeText.match(/(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const low = Number.parseFloat(match[1]);
  const high = Number.parseFloat(match[2]);
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) return null;
  return [low, high];
}

/**
 * Range-aware, tightness-asymmetric scoring distance for a body axis:
 * - Being INSIDE a brand's official [min, max] range scores much better than sitting outside it.
 * - Being LARGER than a size's chart spec (garment too tight / won't button) is penalized more
 *   heavily than having slight breathing room, matching real-world tailoring comfort.
 */
function scoreAxisFitGap(
  measurement: Measurement,
  targetBodyCm: number,
  preference: FitProfile['preference']
): number {
  const tightnessPenalty = preference === 'fitted' ? 1.05 : 1.3;
  const range = parseNumericRangeCm(measurement.method_notes);
  if (range) {
    const [low, high] = range;
    if (targetBodyCm >= low && targetBodyCm <= high) {
      // Inside official range: gentle preference tie-breaker toward midpoint (0..~1.0 cm)
      return Math.abs(measurement.normalized_cm - targetBodyCm) * 0.35;
    }
    if (targetBodyCm > high) {
      // Body exceeds max of size range -> too tight
      return (targetBodyCm - high) * tightnessPenalty + 1.5;
    }
    // Body is below min of size range -> slightly roomy
    return low - targetBodyCm + 1.5;
  }

  const diff = measurement.normalized_cm - targetBodyCm;
  // diff < 0 means size is smaller than target body (tighter)
  return diff < 0 ? Math.abs(diff) * tightnessPenalty : diff;
}

/**
 * Multi-axis deterministic body-chart matcher.
 * Compares user body measurements (chest/bust, waist, hips) against verified official
 * body charts using category-aware axis weighting (e.g., waist & hips for trousers;
 * bust, waist & hips for dresses; chest & waist for tops/outerwear).
 */
export function compareBodyProfileToChart(
  chart: SizeChart | undefined,
  allMeasurements: Measurement[],
  profile: FitProfile | null,
  category?: string
): BodyComparisonOutcome {
  const baseLimitations = [
    chart?.chart_scope === 'brand_body_chart'
      ? 'Matched against the brand’s official body size guide. Specific cuts (boxy, slim, or stretch) may wear differently—check cut notes and the retailer page.'
      : 'Matched against official body measurements. Always confirm fabric stretch and cut intent on the retailer page.',
  ];

  if (!chart || !isVerifiedChart(chart)) {
    return {
      status: 'abstained',
      chart_id: chart?.chart_id ?? 'none',
      chart_scope: chart?.chart_scope ?? 'brand_body_chart',
      source_url: chart?.source_url ?? '',
      source_checked_at: chart?.source_checked_at ?? '',
      verification_status: chart?.verification_status ?? 'unreviewed',
      primary_axes: [],
      fit_summary: 'No verified body chart is available for this piece yet.',
      abstention_reason: 'No verified official body chart is published for this item yet.',
      limitations: baseLimitations,
      rows: [],
    };
  }

  if (chart.measurement_type !== 'body') {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      chart_scope: chart.chart_scope,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      primary_axes: [],
      fit_summary: `This chart uses ${formatMeasurementType(chart.measurement_type)} dimensions.`,
      abstention_reason: `This chart records ${formatMeasurementType(chart.measurement_type)} dimensions, not body measurements. Use flat-lay garment width comparison so APTUM never guesses ease.`,
      limitations: baseLimitations,
      rows: [],
    };
  }

  const chartMeasurements = allMeasurements.filter((m) => m.chart_id === chart.chart_id);
  const sizeOrder: string[] = [];
  const bySize = new Map<string, Measurement[]>();
  for (const m of chartMeasurements) {
    if (!bySize.has(m.size_label)) {
      sizeOrder.push(m.size_label);
      bySize.set(m.size_label, []);
    }
    bySize.get(m.size_label)!.push(m);
  }

  const weights = getCategoryAxisWeights(category ?? chart.category);
  const prefOffset = profile ? getPreferenceOffsetCm(profile.preference) : 0;

  const findAxis = (items: Measurement[], names: string[]) =>
    items.find((m) => names.includes(m.measurement_name));

  const rawRows: BodyComparisonRow[] = sizeOrder.map((sizeLabel) => {
    const items = bySize.get(sizeLabel) ?? [];
    const chestM = findAxis(items, ['body_chest', 'chest', 'body_bust', 'bust']);
    const waistM = findAxis(items, ['body_waist', 'waist']);
    const hipsM = findAxis(items, ['body_hips', 'hips', 'hip']);

    const chestDelta =
      chestM && profile?.chest_cm ? Math.round((chestM.normalized_cm - profile.chest_cm) * 10) / 10 : null;
    const waistDelta =
      waistM && profile?.waist_cm ? Math.round((waistM.normalized_cm - profile.waist_cm) * 10) / 10 : null;
    const hipsDelta =
      hipsM && profile?.hips_cm ? Math.round((hipsM.normalized_cm - profile.hips_cm) * 10) / 10 : null;

    let weightedGapSum = 0;
    let totalWeight = 0;

    if (chestDelta !== null && weights.chest > 0 && profile) {
      const adjGap = scoreAxisFitGap(chestM!, profile.chest_cm! + prefOffset, profile.preference);
      weightedGapSum += adjGap * weights.chest;
      totalWeight += weights.chest;
    }
    if (waistDelta !== null && weights.waist > 0 && profile) {
      const adjGap = scoreAxisFitGap(
        waistM!,
        profile.waist_cm! + prefOffset * 0.8,
        profile.preference
      );
      weightedGapSum += adjGap * weights.waist;
      totalWeight += weights.waist;
    }
    if (hipsDelta !== null && weights.hips > 0 && profile) {
      const adjGap = scoreAxisFitGap(
        hipsM!,
        profile.hips_cm! + prefOffset * 0.8,
        profile.preference
      );
      weightedGapSum += adjGap * weights.hips;
      totalWeight += weights.hips;
    }

    // Fallback: if category preferred waist/hips but user only entered chest (or vice versa), use any overlapping axis
    if (totalWeight === 0 && profile) {
      const fallbackDeltas: number[] = [];
      if (chestDelta !== null && chestM) {
        fallbackDeltas.push(scoreAxisFitGap(chestM, profile.chest_cm! + prefOffset, profile.preference));
      }
      if (waistDelta !== null && waistM) {
        fallbackDeltas.push(
          scoreAxisFitGap(waistM, profile.waist_cm! + prefOffset * 0.8, profile.preference)
        );
      }
      if (hipsDelta !== null && hipsM) {
        fallbackDeltas.push(
          scoreAxisFitGap(hipsM, profile.hips_cm! + prefOffset * 0.8, profile.preference)
        );
      }
      if (fallbackDeltas.length > 0) {
        weightedGapSum = fallbackDeltas.reduce((a, b) => a + b, 0) / fallbackDeltas.length;
        totalWeight = 1;
      }
    }

    const compositeGap = totalWeight > 0 ? Math.round((weightedGapSum / totalWeight) * 10) / 10 : null;

    return {
      size_label: sizeLabel,
      chest_cm: chestM ? chestM.normalized_cm : null,
      chest_range: chestM?.method_notes,
      chest_delta_cm: chestDelta,
      waist_cm: waistM ? waistM.normalized_cm : null,
      waist_range: waistM?.method_notes,
      waist_delta_cm: waistDelta,
      hips_cm: hipsM ? hipsM.normalized_cm : null,
      hips_range: hipsM?.method_notes,
      hips_delta_cm: hipsDelta,
      composite_gap_cm: compositeGap,
    };
  });

  const activeAxes: ('chest' | 'waist' | 'hips')[] = [];
  if (rawRows.some((r) => r.chest_delta_cm !== null) && (weights.chest > 0 || !rawRows.some((r) => r.waist_delta_cm !== null))) {
    activeAxes.push('chest');
  }
  if (rawRows.some((r) => r.waist_delta_cm !== null) && (weights.waist > 0 || activeAxes.length === 0)) {
    activeAxes.push('waist');
  }
  if (rawRows.some((r) => r.hips_delta_cm !== null) && (weights.hips > 0 || activeAxes.length === 0)) {
    activeAxes.push('hips');
  }

  if (!profile || (!profile.chest_cm && !profile.waist_cm && !profile.hips_cm)) {
    return {
      status: 'awaiting_profile',
      chart_id: chart.chart_id,
      chart_scope: chart.chart_scope,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      primary_axes: [],
      fit_summary: 'Save your body measurements in Fit Profile for an instant size match on this chart.',
      limitations: baseLimitations,
      rows: rawRows,
    };
  }

  const scoredRows = rawRows.filter((r) => r.composite_gap_cm !== null);
  if (scoredRows.length === 0) {
    const needed = weights.waist > weights.chest ? 'waist or hips' : 'chest / bust';
    return {
      status: 'awaiting_profile',
      chart_id: chart.chart_id,
      chart_scope: chart.chart_scope,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      primary_axes: [],
      fit_summary: `Add your ${needed} measurement in Fit Profile to match against this chart.`,
      limitations: baseLimitations,
      rows: rawRows,
    };
  }

  let best = scoredRows[0];
  for (const row of scoredRows) {
    if ((row.composite_gap_cm ?? 999) < (best.composite_gap_cm ?? 999)) {
      best = row;
    }
  }

  // Honest abstention when measurements sit well outside the brand's published body range
  if ((best.composite_gap_cm ?? 999) > 9.0) {
    return {
      status: 'abstained',
      chart_id: chart.chart_id,
      chart_scope: chart.chart_scope,
      source_url: chart.source_url,
      source_checked_at: chart.source_checked_at,
      verification_status: chart.verification_status,
      primary_axes: activeAxes,
      fit_summary: 'Outside this chart’s verified range.',
      abstention_reason: `Your body measurements sit ${best.composite_gap_cm?.toFixed(1)} cm away from this chart's closest size (${best.size_label}). APTUM abstains rather than forcing a poor fit.`,
      limitations: baseLimitations,
      rows: rawRows,
    };
  }

  // Detect split-sizing across axes (e.g., bust fits M but hips fit L)
  let betweenSizesNote: string | undefined;
  const bestByAxis: Partial<Record<'chest' | 'waist' | 'hips', string>> = {};
  if (activeAxes.includes('chest')) {
    const cRows = rawRows.filter((r) => r.chest_delta_cm !== null);
    if (cRows.length > 0) {
      bestByAxis.chest = cRows.reduce((a, b) =>
        Math.abs(a.chest_delta_cm!) <= Math.abs(b.chest_delta_cm!) ? a : b
      ).size_label;
    }
  }
  if (activeAxes.includes('waist')) {
    const wRows = rawRows.filter((r) => r.waist_delta_cm !== null);
    if (wRows.length > 0) {
      bestByAxis.waist = wRows.reduce((a, b) =>
        Math.abs(a.waist_delta_cm!) <= Math.abs(b.waist_delta_cm!) ? a : b
      ).size_label;
    }
  }
  if (activeAxes.includes('hips')) {
    const hRows = rawRows.filter((r) => r.hips_delta_cm !== null);
    if (hRows.length > 0) {
      bestByAxis.hips = hRows.reduce((a, b) =>
        Math.abs(a.hips_delta_cm!) <= Math.abs(b.hips_delta_cm!) ? a : b
      ).size_label;
    }
  }

  const isMensChart =
    chart.gender_context === 'Men' ||
    (chart.gender_context !== 'Women' && profile.department === 'Men');
  const upperAxisLabel = isMensChart ? 'Chest' : 'Bust';

  const uniqueAxisSizes = new Set(Object.values(bestByAxis));
  if (uniqueAxisSizes.size > 1) {
    const parts: string[] = [];
    if (bestByAxis.chest) parts.push(`${upperAxisLabel} → ${bestByAxis.chest}`);
    if (bestByAxis.waist) parts.push(`Waist → ${bestByAxis.waist}`);
    if (bestByAxis.hips) parts.push(`Hips → ${bestByAxis.hips}`);
    betweenSizesNote = `Split proportions detected (${parts.join(' · ')}). For structured woven fabrics, size to your largest measurement.`;
  }

  const axisNotes: string[] = [];
  if (best.chest_delta_cm !== null && activeAxes.includes('chest')) {
    axisNotes.push(
      `${upperAxisLabel} ${best.chest_delta_cm >= 0 ? '+' : ''}${best.chest_delta_cm.toFixed(1)} cm`
    );
  }
  if (best.waist_delta_cm !== null && activeAxes.includes('waist')) {
    axisNotes.push(`Waist ${best.waist_delta_cm >= 0 ? '+' : ''}${best.waist_delta_cm.toFixed(1)} cm`);
  }
  if (best.hips_delta_cm !== null && activeAxes.includes('hips')) {
    axisNotes.push(`Hips ${best.hips_delta_cm >= 0 ? '+' : ''}${best.hips_delta_cm.toFixed(1)} cm`);
  }

  const prefTag = profile.preference !== 'regular' ? ` · adjusted for ${profile.preference} fit` : '';
  const fitSummary = `Size ${best.size_label} (${axisNotes.join(' · ')}${prefTag})`;

  return {
    status: 'matched',
    chart_id: chart.chart_id,
    chart_scope: chart.chart_scope,
    source_url: chart.source_url,
    source_checked_at: chart.source_checked_at,
    verification_status: chart.verification_status,
    recommended_size: best.size_label,
    primary_axes: activeAxes,
    fit_summary: fitSummary,
    between_sizes_note: betweenSizesNote,
    limitations: baseLimitations,
    rows: rawRows,
  };
}

/**
 * Checks whether a user's body FitProfile can be transparently compared against a chart.
 * Strictly abstains unless chart is verified AND measurement_type === 'body'.
 */
export function evaluateBodyProfileCompatibility(
  chart: SizeChart | undefined,
  measurements: Measurement[],
  profile: FitProfile | null,
  category?: string
): { canCompare: boolean; message: string; matchedSize?: string } {
  const outcome = compareBodyProfileToChart(chart, measurements, profile, category);
  if (outcome.status === 'matched' && outcome.recommended_size) {
    return {
      canCompare: true,
      matchedSize: outcome.recommended_size,
      message: outcome.fit_summary,
    };
  }
  return {
    canCompare: false,
    message: outcome.abstention_reason ?? outcome.fit_summary,
  };
}

export function formatMeasurementType(type: SizeChart['measurement_type']): string {
  switch (type) {
    case 'flat_lay':
      return 'Flat-lay garment';
    case 'finished_garment':
      return 'Finished garment';
    case 'body':
      return 'Official body chart';
  }
}

export function formatMeasurementLabel(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatVerificationLabel(status: VerificationStatus): string {
  switch (status) {
    case 'verified_official':
      return 'Verified official';
    case 'retailer_supplied':
      return 'Retailer supplied';
    case 'licensed':
      return 'Licensed';
    case 'needs_review':
      return 'Needs review';
    case 'extracted':
      return 'Extracted (unverified)';
    case 'unreviewed':
      return 'Unreviewed draft';
    case 'stale':
      return 'Stale — recheck needed';
    case 'rejected':
      return 'Rejected';
  }
}

/**
 * Generates concise, deterministic fabric-and-cut guidance for a garment so shoppers know
 * how stretch, non-stretch weave, or oversized/fitted cut intent affects their matched size.
 */
export function getGarmentFitGuidance(
  product: Pick<Product, 'fit_label' | 'fabric' | 'category'>,
  preference: FitProfile['preference'] = 'regular'
): string | null {
  const cut = (product.fit_label ?? '').toLowerCase();
  const fabric = (product.fabric ?? '').toLowerCase();
  const cat = (product.category ?? '').toLowerCase();

  const fabricForStretchCheck = fabric.replace(/non[-\s]?stretch/g, '');
  const hasHighStretch =
    /elastane|lycra|spandex|nulu|warpstreme|ribbed|rib knit|stretch|4-way/.test(
      fabricForStretchCheck
    ) || /second-skin|high stretch/.test(cut);
  const isRigidWoven =
    !hasHighStretch &&
    (/non-stretch|rigid|100% cotton denim|100% linen|100% virgin wool|100% wool|100% silk|100% mulberry silk|poplin|oxford/.test(
      fabric
    ) ||
      /rigid|non-stretch/.test(cut));
  const isOversizedCut = /oversized|boxy|dropped shoulder|relaxed|wide leg|wide-leg|baggy|loose/.test(
    cut
  );
  const isFittedCut = /fitted|slim|tailored|second-skin|bodycon|sculpting|cropped|skinny/.test(
    cut
  );

  if (isOversizedCut && isRigidWoven) {
    return preference === 'fitted'
      ? 'Cut intentionally roomy in non-stretch weave—size down one for a closer shoulder and body line.'
      : 'Built with generous ease in structured non-stretch fabric—take your matched size for the intended drape, or size down one for a neater cut.';
  }
  if (isOversizedCut) {
    return preference === 'fitted'
      ? 'This silhouette is cut roomy by design—consider sizing down one if you prefer a closer profile.'
      : 'Relaxed silhouette with built-in drape—take your matched size for the intended effortless fit.';
  }
  if (isFittedCut && hasHighStretch) {
    return 'Close-to-body cut with recovery stretch—take your matched size for a sculpted fit, or size up one for breathable ease.';
  }
  if (isFittedCut && isRigidWoven) {
    return 'Tailored cut in non-stretch fabric—if you sit between sizes or have broader shoulders/hips, size up one for comfort.';
  }
  if (
    isRigidWoven &&
    (cat.includes('trouser') || cat.includes('skirt') || cat.includes('dress') || cat.includes('short'))
  ) {
    return 'Structured non-stretch fabric—prioritize your widest waist or hip measurement so it sits comfortably when seated.';
  }
  if (hasHighStretch) {
    return 'Forgiving stretch fabric—conforms cleanly across slight between-size differences.';
  }
  if (isRigidWoven) {
    return 'Crisp woven fabric with minimal give—stay true to your matched size for balanced movement.';
  }
  return null;
}


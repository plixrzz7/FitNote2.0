import { cleanFabricText, convertToCm, sanitizeRetailerUrl } from './sizingEngine';
import type {
  Brand,
  FitNoteDataset,
  Measurement,
  MeasurementType,
  MeasurementUnit,
  Product,
  ProductVariant,
  SizeChart,
} from '../types/fitnote';

export interface ImportIssue {
  row: number;
  severity: 'error' | 'warning';
  field: string;
  message: string;
}

export interface StagedProductRow {
  rowIndex: number;
  raw: Record<string, unknown>;
  brandName: string;
  externalProductId: string;
  title: string;
  category: string;
  price: number | null;
  colors: string[];
  observedOn?: string;
  productUrl: string;
  sizeGuideUrl?: string;
  imageUrl?: string;
  fitLabel: string;
  fabric: string;
  description: string;
  sizes: string[];
  hasErrors: boolean;
  warnings: string[];
  errors: string[];
  // Optional inline chart parsed from verified-size-data style records
  stagedChart?: {
    measurementType: MeasurementType;
    unit: MeasurementUnit;
    conversionRule: 'none' | 'half_circumference_flat_approx';
    entries: Array<{ size_label: string; measurement_name: string; raw_value: number }>;
  };
}

export interface ImportPreviewReport {
  fileName: string;
  format: 'csv' | 'json';
  totalRows: number;
  validRows: number;
  errorRows: number;
  warningCount: number;
  issues: ImportIssue[];
  stagedRows: StagedProductRow[];
}

export const SYNTHETIC_DEMO_CSV_SAMPLE = `external_product_id,brand,title,category,price,fit_label,fabric,sizes,product_url,size_guide_url,description
LB-DEMO-901,"Love, Bonito",Synthetic Demo Tailored Vest,Tops,49.90,Fitted,"92%Polyester,8%Elastane","XXS|XS|S|M|L",https://www.lovebonito.com/sg,https://www.lovebonito.com/sg,Synthetic demo row for testing CSV import and fabric cleanup.
UQ-DEMO-902,Uniqlo,Synthetic Demo Oxford Shirt,Tops,39.90,Regular,100%Cotton,"XS|S|M|L|XL",https://www.uniqlo.com/sg/en/,,Synthetic demo row with no size guide link yet.
BAD-URL-903,Zara,Synthetic Demo Unsafe Link Check,Dresses,79.90,Regular,100% Linen,"S|M|L",javascript:alert(1),https://www.zara.com/sg/,Intentional bad URL to test validation error detection.
OSN-DEMO-904,Our Second Nature,Synthetic Demo Wide Linen Trouser,Bottoms,88.00,Relaxed,100% Linen,"XS|S|M|M|L",https://www.oursecondnature.com/,https://www.oursecondnature.com/,Intentional duplicate size M to test duplicate variant warning.`;

/**
 * RFC-4180 compatible CSV parser supporting quoted fields and escaped quotes.
 */
export function parseCsvText(csvText: string): Record<string, string>[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (ch === '\n') {
        currentRow.push(currentField.trim());
        if (currentRow.some((cell) => cell.length > 0)) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      record[header] = cells[idx] ?? '';
    });
    return record;
  });
}

function pickField(raw: Record<string, unknown>, candidates: string[]): string {
  for (const key of candidates) {
    const val = raw[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return '';
}

function parsePrice(raw: Record<string, unknown>): { value: number | null; invalid: boolean } {
  const rawCandidate =
    raw.price ?? raw.price_sgd ?? raw.sgd_price ?? raw.retail_price;
  if (rawCandidate === null || rawCandidate === undefined || rawCandidate === '') {
    return { value: null, invalid: false };
  }
  const str = String(rawCandidate).trim();
  if (!str) return { value: null, invalid: false };
  const cleaned = str.replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { value: null, invalid: true };
  }
  return { value: parsed, invalid: false };
}

function parseColors(raw: Record<string, unknown>): string[] {
  if (Array.isArray(raw.colors)) {
    return raw.colors.map((c) => String(c).trim()).filter(Boolean);
  }
  if (typeof raw.colors === 'string' && raw.colors.trim()) {
    return raw.colors.split(/[|;,]/).map((c) => c.trim()).filter(Boolean);
  }
  return [];
}

function parseSizes(raw: Record<string, unknown>): { sizes: string[]; duplicates: string[] } {
  const rawVal = raw.sizes ?? raw.available_sizes ?? raw.variants;
  let tokens: string[] = [];
  if (Array.isArray(rawVal)) {
    tokens = rawVal
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          if ('size_label' in obj) return String(obj.size_label).trim();
          if ('size' in obj) return String(obj.size).trim();
        }
        return '';
      })
      .filter(Boolean);
  } else if (typeof rawVal === 'string' && rawVal.trim()) {
    tokens = rawVal
      .split(/[|;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const seen = new Set<string>();
  const duplicates: string[] = [];
  const unique: string[] = [];
  for (const label of tokens) {
    if (seen.has(label)) {
      duplicates.push(label);
    } else {
      seen.add(label);
      unique.push(label);
    }
  }
  return { sizes: unique, duplicates };
}

function extractInlineChart(raw: Record<string, unknown>): StagedProductRow['stagedChart'] {
  // Format A: FitNote verified-size-data.json `records` with `sizes: [{ size, bust_circumference_cm, flat_chest_width_cm, ... }]`
  if (Array.isArray(raw.sizes) && raw.sizes.length > 0 && typeof raw.sizes[0] === 'object') {
    const entries: Array<{ size_label: string; measurement_name: string; raw_value: number }> = [];
    let hasFlatWidth = false;
    let hasBustCircumference = false;

    for (const item of raw.sizes) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const sizeLabel = String(obj.size ?? obj.size_label ?? '').trim();
      if (!sizeLabel) continue;

      for (const [key, val] of Object.entries(obj)) {
        if (key === 'size' || key === 'size_label') continue;
        const num = Number(val);
        if (!Number.isFinite(num) || num <= 0) continue;
        const cleanName = key.replace(/_cm$/, '');
        if (cleanName.includes('flat_chest_width') || cleanName.includes('body_width')) {
          hasFlatWidth = true;
        }
        if (cleanName.includes('bust_circumference')) {
          hasBustCircumference = true;
        }
        entries.push({ size_label: sizeLabel, measurement_name: cleanName, raw_value: num });
      }
    }

    if (entries.length > 0) {
      const mTypeRaw = String(raw.measurement_type ?? '').toLowerCase();
      const measurementType: MeasurementType = hasFlatWidth
        ? 'flat_lay'
        : mTypeRaw === 'body'
          ? 'body'
          : 'finished_garment';
      return {
        measurementType,
        unit: 'cm',
        conversionRule:
          measurementType === 'finished_garment' && hasBustCircumference
            ? 'half_circumference_flat_approx'
            : 'none',
        entries,
      };
    }
  }

  // Format B: canonical `measurements` array
  if (Array.isArray(raw.measurements) && raw.measurements.length > 0) {
    const mTypeRaw = String(raw.measurement_type ?? '').toLowerCase();
    const measurementType: MeasurementType =
      mTypeRaw === 'flat_lay' || mTypeRaw === 'finished_garment' || mTypeRaw === 'body'
        ? mTypeRaw
        : 'flat_lay';
    const unitRaw = String(raw.unit ?? 'cm').toLowerCase();
    const unit: MeasurementUnit = unitRaw === 'in' || unitRaw === 'inches' ? 'in' : 'cm';

    const entries: Array<{ size_label: string; measurement_name: string; raw_value: number }> = [];
    for (const item of raw.measurements) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const size_label = String(rec.size_label ?? rec.size ?? '').trim();
      const measurement_name = String(rec.measurement_name ?? 'body_width').trim();
      const val = Number(rec.raw_value ?? rec.value ?? rec.cm);
      if (size_label && Number.isFinite(val) && val > 0) {
        entries.push({ size_label, measurement_name, raw_value: val });
      }
    }
    if (entries.length > 0) {
      return {
        measurementType,
        unit,
        conversionRule: measurementType === 'finished_garment' ? 'half_circumference_flat_approx' : 'none',
        entries,
      };
    }
  }

  return undefined;
}

/**
 * Validates and stages an imported CSV or JSON file without modifying the live catalog yet.
 */
export function parseAndValidateImport(
  fileName: string,
  content: string,
  existingProductIds: ReadonlySet<string>
): ImportPreviewReport {
  const isJson = fileName.toLowerCase().endsWith('.json') || content.trim().startsWith('{') || content.trim().startsWith('[');
  const format: 'csv' | 'json' = isJson ? 'json' : 'csv';
  const issues: ImportIssue[] = [];
  let rawRows: Record<string, unknown>[] = [];

  if (format === 'json') {
    try {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        rawRows = parsed.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.products)) {
          rawRows = obj.products as Record<string, unknown>[];
        } else if (Array.isArray(obj.items)) {
          rawRows = obj.items as Record<string, unknown>[];
        } else if (Array.isArray(obj.records)) {
          rawRows = obj.records as Record<string, unknown>[];
        } else {
          issues.push({
            row: 0,
            severity: 'error',
            field: 'root',
            message: 'JSON object must contain a top-level array or a `products` / `items` / `records` array.',
          });
        }
      }
    } catch (err) {
      issues.push({
        row: 0,
        severity: 'error',
        field: 'json',
        message: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse file'}`,
      });
    }
  } else {
    rawRows = parseCsvText(content);
    if (rawRows.length === 0) {
      issues.push({
        row: 0,
        severity: 'error',
        field: 'csv',
        message: 'CSV appears empty or missing a header row.',
      });
    }
  }

  const seenExternalIds = new Set<string>();
  const stagedRows: StagedProductRow[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    const title = pickField(raw, ['title', 'name', 'product_name', 'item']);
    const brandName = pickField(raw, ['brand', 'brand_name', 'retailer']);
    const category = pickField(raw, ['category', 'type', 'department']) || 'Tops';
    const externalProductId =
      pickField(raw, ['external_product_id', 'product_code', 'product_id', 'sku', 'id']) ||
      `IMP-${Date.now().toString(36).toUpperCase()}-${rowNum}`;
    const priceParsed = parsePrice(raw);
    const colors = parseColors(raw);
    const observedOn = pickField(raw, ['observed_on', 'source_checked_at']) || undefined;
    const rawProductUrl = pickField(raw, ['product_url', 'source_url', 'url', 'link', 'retailer_url']);
    const rawSizeGuideUrl = pickField(raw, ['size_guide_url', 'sizeGuide', 'size_guide', 'chart_url']);
    const rawImageUrl = pickField(raw, ['image_url', 'image', 'photo_url', 'thumbnail_url']);
    const fitLabel = pickField(raw, ['fit_label', 'cut', 'fit']) || 'Regular';
    const fabricRaw = pickField(raw, ['fabric', 'material', 'composition']);
    const fabric = cleanFabricText(fabricRaw);
    const description = pickField(raw, ['description', 'notes', 'summary']) || 'Imported record awaiting editorial review.';

    if (!title) {
      errors.push('Missing required product title.');
      issues.push({ row: rowNum, severity: 'error', field: 'title', message: 'Missing required product title.' });
    }
    if (!brandName) {
      errors.push('Missing required brand name.');
      issues.push({ row: rowNum, severity: 'error', field: 'brand', message: 'Missing required brand name.' });
    }
    if (priceParsed.invalid) {
      errors.push('Price must be a valid positive number (SGD) or blank/null.');
      issues.push({ row: rowNum, severity: 'error', field: 'price', message: 'Invalid numeric price.' });
    } else if (priceParsed.value === null) {
      warnings.push('No snapshot price supplied — card will display "Check retailer".');
      issues.push({ row: rowNum, severity: 'warning', field: 'price', message: 'Snapshot price is blank/null.' });
    }

    const safeProductUrl = sanitizeRetailerUrl(rawProductUrl);
    if (!safeProductUrl) {
      errors.push(`Unsafe or invalid product URL: "${rawProductUrl || '(empty)'}"`);
      issues.push({
        row: rowNum,
        severity: 'error',
        field: 'product_url',
        message: 'Product URL must be a valid http(s) link.',
      });
    }

    let safeSizeGuideUrl: string | undefined;
    if (rawSizeGuideUrl) {
      const sanitized = sanitizeRetailerUrl(rawSizeGuideUrl);
      if (!sanitized) {
        warnings.push('Ignored unsafe or invalid size_guide_url.');
        issues.push({
          row: rowNum,
          severity: 'warning',
          field: 'size_guide_url',
          message: 'Ignored invalid size guide URL.',
        });
      } else {
        safeSizeGuideUrl = sanitized;
      }
    } else {
      warnings.push('No size_guide_url provided — item will appear as "No chart yet" unless a chart is verified.');
      issues.push({
        row: rowNum,
        severity: 'warning',
        field: 'size_guide_url',
        message: 'No size guide URL supplied.',
      });
    }

    let safeImageUrl: string | undefined;
    if (rawImageUrl) {
      const sanitizedImg = sanitizeRetailerUrl(rawImageUrl);
      if (!sanitizedImg) {
        warnings.push('Ignored unsafe or invalid image_url.');
        issues.push({
          row: rowNum,
          severity: 'warning',
          field: 'image_url',
          message: 'Ignored invalid image URL.',
        });
      } else {
        safeImageUrl = sanitizedImg;
      }
    }

    if (seenExternalIds.has(externalProductId)) {
      warnings.push(`Duplicate external_product_id "${externalProductId}" within this file.`);
      issues.push({
        row: rowNum,
        severity: 'warning',
        field: 'external_product_id',
        message: `Duplicate product ID "${externalProductId}" in batch.`,
      });
    }
    seenExternalIds.add(externalProductId);

    if (existingProductIds.has(externalProductId)) {
      warnings.push(`Product ID "${externalProductId}" already exists in catalogue; importing creates a separate draft for review.`);
      issues.push({
        row: rowNum,
        severity: 'warning',
        field: 'external_product_id',
        message: `Matches existing external_product_id "${externalProductId}".`,
      });
    }

    const { sizes, duplicates } = parseSizes(raw);
    if (duplicates.length > 0) {
      warnings.push(`Duplicate size variant(s) deduplicated: ${duplicates.join(', ')}`);
      issues.push({
        row: rowNum,
        severity: 'warning',
        field: 'sizes',
        message: `Duplicate variant label(s) removed: ${duplicates.join(', ')}`,
      });
    }
    if (fabricRaw && fabricRaw !== fabric) {
      warnings.push(`Normalized fabric spacing ("${fabricRaw}" → "${fabric}").`);
    }

    const stagedChart = extractInlineChart(raw);

    stagedRows.push({
      rowIndex: rowNum,
      raw,
      brandName,
      externalProductId,
      title,
      category,
      price: priceParsed.value,
      colors,
      observedOn,
      productUrl: safeProductUrl ?? '',
      sizeGuideUrl: safeSizeGuideUrl,
      imageUrl: safeImageUrl,
      fitLabel,
      fabric,
      description,
      sizes,
      hasErrors: errors.length > 0,
      warnings,
      errors,
      stagedChart,
    });
  });

  const validRows = stagedRows.filter((r) => !r.hasErrors).length;
  return {
    fileName,
    format,
    totalRows: stagedRows.length,
    validRows,
    errorRows: stagedRows.length - validRows,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    issues,
    stagedRows,
  };
}

/**
 * Commits all valid staged rows into the canonical dataset as `draft` products
 * and `unreviewed` size charts (never auto-verifies or overwrites existing verified chart history).
 */
export function commitStagedImportToDataset(
  dataset: FitNoteDataset,
  report: ImportPreviewReport,
  reviewer: string,
  markAsSynthetic = false
): { nextDataset: FitNoteDataset; importedCount: number } {
  const validRows = report.stagedRows.filter((r) => !r.hasErrors);
  if (validRows.length === 0) {
    return { nextDataset: dataset, importedCount: 0 };
  }

  const now = new Date().toISOString();
  const nextBrands: Brand[] = [...dataset.brands];
  const nextProducts: Product[] = [...dataset.products];
  const nextVariants: ProductVariant[] = [...dataset.variants];
  const nextCharts: SizeChart[] = [...dataset.size_charts];
  const nextMeasurements: Measurement[] = [...dataset.measurements];

  for (const row of validRows) {
    let brand = nextBrands.find(
      (b) => b.name.toLowerCase() === row.brandName.toLowerCase()
    );
    if (!brand) {
      brand = {
        brand_id: `brand_${row.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: row.brandName,
        market: 'SG',
        website: row.productUrl,
        sizing_systems: ['Imported'],
        notes: 'Added automatically from import batch.',
      };
      nextBrands.push(brand);
    }

    const uid = `${Date.now().toString(36)}_${row.rowIndex}`;
    const productId = `prod_imp_${uid}`;

    nextProducts.unshift({
      product_id: productId,
      retailer_id: dataset.retailers[0]?.retailer_id ?? 'ret_imported',
      brand_id: brand.brand_id,
      external_product_id: row.externalProductId,
      title: row.title,
      category: row.category,
      description: row.description,
      product_url: row.productUrl,
      size_guide_url: row.sizeGuideUrl,
      image_url: row.imageUrl,
      currency: 'SGD',
      price: row.price,
      colors: row.colors,
      fit_label: row.fitLabel,
      fabric: row.fabric,
      market: 'SG',
      status: 'draft', // Always enters as draft until reviewed & published
      data_origin: markAsSynthetic ? 'synthetic_demo' : 'imported',
      observed_on: row.observedOn,
      first_seen_at: now,
      last_seen_at: now,
    });

    row.sizes.forEach((sizeLabel, i) => {
      nextVariants.push({
        variant_id: `var_${productId}_${i}`,
        product_id: productId,
        retailer_variant_id: `${row.externalProductId}-${sizeLabel}`,
        size_label: sizeLabel,
        size_system: 'Imported',
        size_type: 'regular',
        colour: 'Unspecified',
        availability: 'unverified_snapshot',
      });
    });

    if (row.stagedChart) {
      const chartId = `chart_imp_${uid}`;
      nextCharts.push({
        chart_id: chartId,
        brand_id: brand.brand_id,
        product_id: productId,
        category: row.category,
        market: 'SG',
        chart_scope: row.stagedChart.measurementType === 'body' ? 'brand_body_chart' : 'product_garment_chart',
        measurement_type: row.stagedChart.measurementType,
        source_url: row.sizeGuideUrl ?? row.productUrl,
        source_type: markAsSynthetic ? 'synthetic_demo' : 'retailer_feed',
        source_checked_at: now.slice(0, 10),
        reviewer,
        verification_status: 'unreviewed', // Never auto-verified!
        version: 1,
        conversion_rule: row.stagedChart.conversionRule,
        notes: `Imported from ${report.fileName}; awaiting verification against official source.`,
        data_origin: markAsSynthetic ? 'synthetic_demo' : 'imported',
      });

      row.stagedChart.entries.forEach((entry, idx) => {
        nextMeasurements.push({
          measurement_id: `m_${chartId}_${idx}`,
          chart_id: chartId,
          size_label: entry.size_label,
          measurement_name: entry.measurement_name,
          measurement_type: row.stagedChart!.measurementType,
          measurement_point: 'Imported measurement (verify point against source)',
          raw_value: entry.raw_value,
          raw_unit: row.stagedChart!.unit,
          normalized_cm: convertToCm(entry.raw_value, row.stagedChart!.unit),
        });
      });
    }
  }

  const auditEntry = {
    audit_id: `aud_${Date.now().toString(36)}`,
    entity_type: 'import_batch' as const,
    entity_id: report.fileName,
    action: 'imported' as const,
    reviewer: reviewer || 'Local Reviewer',
    timestamp: now,
    summary: `Imported ${validRows.length} draft product(s) from ${report.fileName} (${report.errorRows} skipped due to validation errors).`,
  };

  return {
    importedCount: validRows.length,
    nextDataset: {
      ...dataset,
      brands: nextBrands,
      products: nextProducts,
      variants: nextVariants,
      size_charts: nextCharts,
      measurements: nextMeasurements,
      audit_log: [auditEntry, ...dataset.audit_log],
    },
  };
}

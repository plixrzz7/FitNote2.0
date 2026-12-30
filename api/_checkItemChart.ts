import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

export type ChartApiRequest = IncomingMessage & { body?: unknown };
export type ChartApiResponse = ServerResponse;

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_CUTS = new Set([
  'regular',
  'boxy',
  'slim',
  'oversized',
  'asian_cut',
  'cropped',
]);

const ALLOWED_CATEGORIES = new Set(['top', 'bottom', 'outerwear', 'dress']);
const ALLOWED_DEPARTMENTS = new Set(['Men', 'Women', 'Unisex']);

interface ChartRow {
  sizeLabel: string;
  chestCm: number | null;
  chestIsFlat: boolean;
  waistCm?: number | null;
  waistIsFlat?: boolean;
  hipsCm?: number | null;
  hipsIsFlat?: boolean;
  lengthCm: number | null;
  shoulderCm: number | null;
  inseamCm?: number | null;
  heightMinCm?: number | null;
  heightMaxCm?: number | null;
  weightMinKg?: number | null;
  weightMaxKg?: number | null;
}

export interface ChartScanResponse {
  ok: true;
  isSizeChart: boolean;
  garmentCategory: 'top' | 'bottom' | 'outerwear' | 'dress';
  department: 'Men' | 'Women' | 'Unisex';
  measurementType: 'garment' | 'body' | 'height_weight';
  rows: ChartRow[];
  visualCut: string;
  visualNotes: string;
  garmentLabel: string;
}

function readEnvFileValue(filePath: string, keyNames: string[]): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const k = trimmed.slice(0, eqIdx).trim();
      if (!keyNames.includes(k)) continue;
      const rawVal = trimmed.slice(eqIdx + 1).trim();
      const unquoted = rawVal.replace(/^(['"])(.*)\1$/, '$2').trim();
      if (unquoted) return unquoted;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveApiKey(): string | null {
  const fromEnv = process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim() || '';
  if (fromEnv) return fromEnv;
  const cwd = process.cwd();
  for (const filename of ['.env.local', '.env']) {
    const val = readEnvFileValue(path.resolve(cwd, filename), ['GEMINI_API_KEY', 'API_KEY']);
    if (val) return val;
  }
  return null;
}

function sendJson(res: ChartApiResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: ChartApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 10 * 1024 * 1024) {
      const err = new Error('Uploaded image is too large.') as Error & { status?: number };
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function sanitizeNumber(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

function normalizeChartRows(rows: ChartRow[], measurementType: 'garment' | 'body' | 'height_weight'): ChartRow[] {
  if (!rows.length) return [];
  const chestVals = rows.map((r) => r.chestCm).filter((v): v is number => v !== null);
  const waistVals = rows.map((r) => r.waistCm).filter((v): v is number => v != null);
  const hipsVals = rows.map((r) => r.hipsCm).filter((v): v is number => v != null);

  const chartChestFlat =
    measurementType === 'body'
      ? false
      : chestVals.length > 0 && chestVals.filter((v) => v <= 75).length >= Math.ceil(chestVals.length / 2);
  const chartWaistFlat =
    measurementType === 'body'
      ? false
      : waistVals.length > 0 && waistVals.filter((v) => v <= 58).length >= Math.ceil(waistVals.length / 2);
  const chartHipsFlat =
    measurementType === 'body'
      ? false
      : hipsVals.length > 0 && hipsVals.filter((v) => v <= 68).length >= Math.ceil(hipsVals.length / 2);

  return rows.map((r) => ({
    ...r,
    chestIsFlat: r.chestCm !== null ? chartChestFlat : r.chestIsFlat,
    waistIsFlat: r.waistCm != null ? chartWaistFlat : r.waistIsFlat,
    hipsIsFlat: r.hipsCm != null ? chartHipsFlat : r.hipsIsFlat,
  }));
}

export async function handleCheckItemChart(
  req: ChartApiRequest,
  res: ChartApiResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

    if (!rawBase64 || !ALLOWED_MIME_TYPES.has(mimeType)) {
      sendJson(res, 400, { error: 'Please upload a valid JPG, PNG, or WebP image.' });
      return;
    }

    const cleanBase64 = rawBase64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    if (cleanBase64.length > 6_500_000) {
      sendJson(res, 413, { error: 'Image is too large. Please keep uploads under 5 MB.' });
      return;
    }

    const apiKey = resolveApiKey();
    if (!apiKey) {
      sendJson(res, 503, { error: 'Chart reader is currently offline.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      store: false,
      generation_config: {
        thinking_level: 'minimal',
      },
      system_instruction:
        'You are an expert apparel sizing OCR parser for APTUM. Inspect an uploaded clothing photo or size chart screenshot.\n' +
        'CRITICAL HONESTY & ACCURACY RULES:\n' +
        '1) Only set is_size_chart=true and populate rows when numeric garment, body, or height/weight measurements are literally printed and readable in the image.\n' +
        '2) Convert ALL imperial values to metric: inches * 2.54 = cm, lbs * 0.4536 = kg, feet/inches to cm. Round to 1 decimal place.\n' +
        '3) Identify garment_category: "top" (tees, shirts, polos, hoodies, sweaters), "outerwear" (jackets, coats, blazers), "bottom" (pants, trousers, jeans, shorts, skirts), or "dress" (dresses, jumpsuits, rompers).\n' +
        '4) Identify department: "Men", "Women", or "Unisex".\n' +
        '5) Identify measurement_type: "garment" (finished garment / flat-lay / pit-to-pit / width & length), "body" ("Measure yourself" / "To fit chest/waist/hips"), or "height_weight" (Height × Weight matrix).\n' +
        '6) For flat half-measurements (pit-to-pit / laid-flat chest 40–88 cm, flat half-waist 28–58 cm, flat half-hips 36–68 cm), keep the flat number and set chest_is_flat/waist_is_flat/hips_is_flat=true. For full circumferences or body guides, set *_is_flat=false. For ranges like "86-94", use the midpoint (90).\n' +
        '7) Extract ALL sizes shown (XXS–5XL, numeric waist 26–44, EU/UK/US sizes) with chest_cm, waist_cm, hips_cm, length_cm, shoulder_cm, inseam_cm, and/or height/weight bands.\n' +
        '8) If it is a standalone clothing photo with NO printed numbers, set is_size_chart=false, rows=[], and describe the visible silhouette honestly in visual_cut and 1-sentence visual_notes.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Inspect this image carefully. Extract all printed size chart rows in metric (cm / kg) if present, or identify the visible silhouette/cut if it is only a garment photo.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            is_size_chart: {
              type: 'boolean',
              description: 'True only if numeric garment, body, or height/weight measurements are clearly printed in the image.',
            },
            garment_label: {
              type: 'string',
              description: 'Short garment description, e.g. "Heavyweight boxy tee" or "Wide-leg trousers size chart".',
            },
            garment_category: {
              type: 'string',
              description: 'One of: top, bottom, outerwear, dress.',
            },
            department: {
              type: 'string',
              description: 'One of: Men, Women, Unisex.',
            },
            measurement_type: {
              type: 'string',
              description: 'One of: garment, body, height_weight.',
            },
            visual_cut: {
              type: 'string',
              description: 'One of: regular, boxy, slim, oversized, asian_cut, cropped.',
            },
            visual_notes: {
              type: 'string',
              description: 'Short 1-sentence visual drape note without inventing cm numbers.',
            },
            rows: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  size_label: { type: 'string' },
                  chest_cm: { type: 'number' },
                  chest_is_flat: { type: 'boolean' },
                  waist_cm: { type: 'number' },
                  waist_is_flat: { type: 'boolean' },
                  hips_cm: { type: 'number' },
                  hips_is_flat: { type: 'boolean' },
                  length_cm: { type: 'number' },
                  shoulder_cm: { type: 'number' },
                  inseam_cm: { type: 'number' },
                  height_min_cm: { type: 'number' },
                  height_max_cm: { type: 'number' },
                  weight_min_kg: { type: 'number' },
                  weight_max_kg: { type: 'number' },
                },
                required: ['size_label'],
              },
            },
          },
          required: [
            'is_size_chart',
            'garment_label',
            'garment_category',
            'department',
            'measurement_type',
            'visual_cut',
            'visual_notes',
            'rows',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      is_size_chart?: unknown;
      garment_label?: unknown;
      garment_category?: unknown;
      department?: unknown;
      measurement_type?: unknown;
      visual_cut?: unknown;
      visual_notes?: unknown;
      rows?: unknown[];
    };

    const rawRows = Array.isArray(parsed.rows) ? parsed.rows : [];
    const parsedRows: ChartRow[] = rawRows
      .slice(0, 16)
      .map((entry) => {
        const rec = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const sizeLabel =
          typeof rec.size_label === 'string' && rec.size_label.trim()
            ? rec.size_label.trim().slice(0, 16)
            : '';
        const chestCm = sanitizeNumber(rec.chest_cm, 32, 185);
        const waistCm = sanitizeNumber(rec.waist_cm, 24, 165);
        const hipsCm = sanitizeNumber(rec.hips_cm, 32, 185);
        const lengthCm = sanitizeNumber(rec.length_cm, 25, 165);
        const shoulderCm = sanitizeNumber(rec.shoulder_cm, 28, 78);
        const inseamCm = sanitizeNumber(rec.inseam_cm, 5, 105);
        const heightMinCm = sanitizeNumber(rec.height_min_cm, 130, 225);
        const heightMaxCm = sanitizeNumber(rec.height_max_cm, 130, 225);
        const weightMinKg = sanitizeNumber(rec.weight_min_kg, 30, 220);
        const weightMaxKg = sanitizeNumber(rec.weight_max_kg, 30, 220);
        const chestIsFlat =
          typeof rec.chest_is_flat === 'boolean'
            ? rec.chest_is_flat
            : chestCm !== null
              ? chestCm <= 75
              : true;
        const waistIsFlat =
          typeof rec.waist_is_flat === 'boolean'
            ? rec.waist_is_flat
            : waistCm !== null
              ? waistCm <= 58
              : false;
        const hipsIsFlat =
          typeof rec.hips_is_flat === 'boolean'
            ? rec.hips_is_flat
            : hipsCm !== null
              ? hipsCm <= 68
              : false;
        return {
          sizeLabel,
          chestCm,
          chestIsFlat,
          waistCm,
          waistIsFlat,
          hipsCm,
          hipsIsFlat,
          lengthCm,
          shoulderCm,
          inseamCm,
          heightMinCm,
          heightMaxCm,
          weightMinKg,
          weightMaxKg,
        };
      })
      .filter(
        (r) =>
          Boolean(r.sizeLabel) &&
          (r.chestCm !== null ||
            r.waistCm !== null ||
            r.hipsCm !== null ||
            r.lengthCm !== null ||
            r.shoulderCm !== null ||
            r.inseamCm !== null ||
            r.weightMinKg !== null ||
            r.weightMaxKg !== null ||
            r.heightMinCm !== null ||
            r.heightMaxCm !== null)
      );

    const rawCat =
      typeof parsed.garment_category === 'string'
        ? parsed.garment_category.trim().toLowerCase()
        : 'top';
    let garmentCategory: ChartScanResponse['garmentCategory'] = ALLOWED_CATEGORIES.has(rawCat)
      ? (rawCat as ChartScanResponse['garmentCategory'])
      : 'top';
    if (
      parsedRows.length > 0 &&
      parsedRows.every((r) => r.chestCm === null && r.shoulderCm === null) &&
      parsedRows.some((r) => r.waistCm != null || r.inseamCm != null)
    ) {
      garmentCategory = 'bottom';
    }

    const rawDept =
      typeof parsed.department === 'string' ? parsed.department.trim() : 'Unisex';
    const normalizedDept =
      rawDept.toLowerCase() === 'men' || rawDept.toLowerCase() === 'mens'
        ? 'Men'
        : rawDept.toLowerCase() === 'women' || rawDept.toLowerCase() === 'womens'
          ? 'Women'
          : 'Unisex';
    const department: ChartScanResponse['department'] = ALLOWED_DEPARTMENTS.has(normalizedDept)
      ? (normalizedDept as ChartScanResponse['department'])
      : 'Unisex';

    const rawMType =
      typeof parsed.measurement_type === 'string'
        ? parsed.measurement_type.trim().toLowerCase()
        : 'garment';
    let measurementType: ChartScanResponse['measurementType'] =
      rawMType === 'height_weight'
        ? 'height_weight'
        : rawMType === 'body'
          ? 'body'
          : 'garment';
    if (
      parsedRows.length > 0 &&
      parsedRows.every(
        (r) =>
          r.chestCm === null &&
          r.waistCm === null &&
          r.hipsCm === null &&
          r.lengthCm === null &&
          r.shoulderCm === null
      ) &&
      parsedRows.some((r) => r.weightMinKg != null || r.heightMinCm != null)
    ) {
      measurementType = 'height_weight';
    }

    const cleanedRows = normalizeChartRows(parsedRows, measurementType);
    const isSizeChart = Boolean(parsed.is_size_chart) && cleanedRows.length > 0;
    const rawCut =
      typeof parsed.visual_cut === 'string' ? parsed.visual_cut.trim().toLowerCase() : 'regular';
    const visualCut = ALLOWED_CUTS.has(rawCut) ? rawCut : 'regular';
    const visualNotes =
      typeof parsed.visual_notes === 'string' ? parsed.visual_notes.trim().slice(0, 220) : '';
    const garmentLabel =
      typeof parsed.garment_label === 'string' ? parsed.garment_label.trim().slice(0, 80) : '';

    const responsePayload: ChartScanResponse = {
      ok: true,
      isSizeChart,
      garmentCategory,
      department,
      measurementType,
      rows: isSizeChart ? cleanedRows : [],
      visualCut,
      visualNotes,
      garmentLabel,
    };

    sendJson(res, 200, responsePayload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to read uploaded image right now.';
    sendJson(res, 502, { error: message });
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  calibrateHeightFromLandmarks,
  type CalibratedHeightResult,
  type HeightLandmarkPayload,
} from './src/lib/heightCalibration.ts';
import {
  calibrateVisionEstimate,
  triangulateBrandAnchors,
  type CalibratedScanOutput,
  type EmpiricalAnchorSummary,
  type FrameSomatotype,
  type KnownBrandInput,
  type RawVisionEstimate,
} from './src/lib/aptumAnthropometrics.ts';
import { FitScanStabilityLayer } from './src/lib/fitScanCache.ts';
import { handleCheckItemChart } from './api/_checkItemChart.ts';
import { handleCheckItemLink } from './api/_checkItemLink.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_DEPARTMENTS = new Set(['Auto', 'Women', 'Men', 'Unisex']);
const ALLOWED_PREFERENCES = new Set(['fitted', 'regular', 'relaxed', 'oversized']);
const ALLOWED_ANGLES = new Set(['front', 'side', 'back', 'full']);
const ALLOWED_BUILDS = new Set<FrameSomatotype>([
  'lean_slim',
  'athletic_taper',
  'balanced_average',
  'broad_muscular',
  'curvy_full',
]);

interface IncomingScanImage {
  imageBase64?: unknown;
  mimeType?: unknown;
  angle?: unknown;
  width?: unknown;
  height?: unknown;
}

interface NormalizedScanImage {
  base64: string;
  mimeType: string;
  angle: string;
  width?: number;
  height?: number;
}

interface AiFitScanPayload {
  imageBase64?: unknown;
  mimeType?: unknown;
  images?: unknown;
  heightCm?: unknown;
  weightKg?: unknown;
  trouserWaistInches?: unknown;
  userBuild?: unknown;
  department?: unknown;
  preference?: unknown;
  knownBrandRef?: KnownBrandInput;
  knownBrandRefs?: unknown;
  fitFeedbackHistory?: unknown;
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

function resolveGeminiApiKey(): string | null {
  const fromProcess =
    process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim() || '';
  if (fromProcess) return fromProcess;

  const keyNames = ['GEMINI_API_KEY', 'API_KEY'];
  for (const filename of ['.env.local', '.env']) {
    const val = readEnvFileValue(path.resolve(__dirname, filename), keyNames);
    if (val) return val;
  }
  return null;
}

let cachedGeminiKey: string | null = null;
let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  if (cachedGeminiClient && cachedGeminiKey === apiKey) {
    return cachedGeminiClient;
  }
  cachedGeminiKey = apiKey;
  cachedGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedGeminiClient;
}

function parseErrorStatus(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number' &&
      (err as { status: number }).status) ||
    0;

  if (
    statusMatch === 403 ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('API_KEY_INVALID')
  ) {
    return {
      status: statusMatch || 403,
      message:
        'The Gemini API key appears invalid or lacks permission. Please verify your key in Settings > Secrets.',
    };
  }

  if (statusMatch === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'APTUM AI rate limit reached. Please wait a moment and try again, or check your quota in Settings > Secrets.',
    };
  }

  return {
    status: statusMatch >= 400 && statusMatch < 600 ? statusMatch : 502,
    message: `APTUM AI Fit Scan could not complete right now: ${rawMessage}`,
  };
}

const FIT_SCAN_SCHEMA = {
  type: 'object',
  properties: {
    photo_usable: { type: 'boolean' },
    detected_department: { type: 'string', enum: ['Men', 'Women', 'Unisex'] },
    frame_somatotype: {
      type: 'string',
      enum: ['lean_slim', 'athletic_taper', 'balanced_average', 'broad_muscular', 'curvy_full'],
    },
    camera_distance_class: {
      type: 'string',
      enum: ['close_wide_angle', 'standard_standing', 'mirror_selfie'],
    },
    estimated_height_cm: { type: 'number' },
    clothing_bulk_class: {
      type: 'string',
      enum: [
        'compression_or_athletic',
        'fitted_everyday',
        'regular_drape',
        'loose_or_oversized',
        'heavy_outerwear',
      ],
    },
    estimated_frontal_widths_cm: {
      type: 'object',
      properties: {
        chest_width_cm: { type: 'number' },
        waist_width_cm: { type: 'number' },
        hip_width_cm: { type: 'number' },
      },
      required: ['chest_width_cm', 'waist_width_cm', 'hip_width_cm'],
    },
    estimated_side_depths_cm: {
      type: 'object',
      properties: {
        chest_depth_cm: { type: 'number' },
        waist_depth_cm: { type: 'number' },
        hip_depth_cm: { type: 'number' },
      },
      required: ['chest_depth_cm', 'waist_depth_cm', 'hip_depth_cm'],
    },
    depth_to_width_ratios: {
      type: 'object',
      properties: {
        chest_ratio: { type: 'number' },
        waist_ratio: { type: 'number' },
        hip_ratio: { type: 'number' },
      },
      required: ['chest_ratio', 'waist_ratio', 'hip_ratio'],
    },
    chest_cm: { type: 'number' },
    waist_cm: { type: 'number' },
    hips_cm: { type: 'number' },
    inseam_cm: { type: 'number' },
    shoulder_width_cm: { type: 'number' },
    detected_build: { type: 'string' },
    quality_feedback: { type: 'string' },
  },
  required: [
    'photo_usable',
    'detected_department',
    'frame_somatotype',
    'camera_distance_class',
    'estimated_height_cm',
    'clothing_bulk_class',
    'estimated_frontal_widths_cm',
    'estimated_side_depths_cm',
    'depth_to_width_ratios',
    'chest_cm',
    'waist_cm',
    'hips_cm',
    'inseam_cm',
    'shoulder_width_cm',
    'detected_build',
    'quality_feedback',
  ],
};

const SYSTEM_INSTRUCTION = `APTUM ISO 8559 Anthropometry AI. Estimate snug bare-body tailor tape measurements (cm) accurately from clothing photos with zero Western-average bias.
1. Estimate estimated_height_cm from barefoot cranial/leg proportions (subtract shoe sole height).
2. Classify clothing_bulk_class and camera_distance_class carefully.
3. Estimate bare-body frontal torso widths (cm), stripping garment drape and excluding hanging arms/sleeves and trouser pocket flare:
   - chest_width_cm: torso breadth directly across the chest at armpit creases (NOT outer sleeves).
   - waist_width_cm: narrowest natural waist crease (~2 cm above navel).
   - hip_width_cm: fullest seat/pelvis silhouette.
4. Estimate depth_to_width_ratios (b/a, ALWAYS strictly between 0.58 and 0.84): lean_slim 0.60-0.65, athletic_taper 0.70-0.74, balanced_average 0.69-0.73, broad_muscular/curvy_full 0.74-0.82. Populate estimated_side_depths_cm ONLY when a side photo is provided; otherwise set all three to 0.
5. Report snug bare-body circumferences (chest_cm, waist_cm, hips_cm) matching the person's actual frame and stripped clothing widths, shoulder_width_cm (acromion to acromion), and inseam_cm (~44.5% men / 44% women of barefoot height).
6. detected_build <= 3 words. quality_feedback <= 10 words.`;

const HEIGHT_ESTIMATE_SCHEMA = {
  type: 'object',
  properties: {
    is_full_body: { type: 'boolean' },
    crown_y: { type: 'number' },
    chin_y: { type: 'number' },
    heel_y: { type: 'number' },
    apparent_shoe_sole_cm: { type: 'number' },
    reference_object: {
      type: 'string',
      enum: [
        'door_frame',
        'door_handle_to_floor',
        'light_switch_to_floor',
        'countertop_to_floor',
        'chair_seat_to_floor',
        'none',
      ],
    },
    ref_top_y: { type: 'number' },
    ref_bottom_y: { type: 'number' },
    ref_real_height_cm: { type: 'number' },
    direct_estimate_cm: { type: 'number' },
    detected_department: { type: 'string', enum: ['Men', 'Women', 'Unisex'] },
  },
  required: [
    'is_full_body',
    'crown_y',
    'chin_y',
    'heel_y',
    'apparent_shoe_sole_cm',
    'reference_object',
    'ref_top_y',
    'ref_bottom_y',
    'ref_real_height_cm',
    'direct_estimate_cm',
    'detected_department',
  ],
};

const HEIGHT_ESTIMATE_SYSTEM = `Fast vertical landmark detector for barefoot height measurement.
Return normalized vertical positions (0 = top edge of photo, 1000 = bottom edge):
- is_full_body: true ONLY if BOTH top of head AND bottoms of feet/shoes are clearly visible inside frame.
- crown_y: top of skull (exclude tall/puffy hair).
- chin_y: bottom of chin.
- heel_y: bottom of heel/sole touching floor.
- apparent_shoe_sole_cm: 0 (barefoot/socks), 2.5 (flat sneaker), 3.5 (running shoe), 4.5 (chunky/boot).
- reference_object: pick ONLY if a real vertical anchor sits at nearly the SAME depth plane as the person AND its floor contact is visible (door_frame ~203 cm, door_handle_to_floor ~97 cm, light_switch_to_floor ~116 cm, countertop_to_floor ~90 cm, chair_seat_to_floor ~45 cm), else "none".
- ref_top_y, ref_bottom_y, ref_real_height_cm: exact 0..1000 span of that anchor (0 if none).
- direct_estimate_cm: barefoot standing height estimate in whole cm (140..210). Do NOT estimate weight.`;

type HeightEstimateOutput = CalibratedHeightResult;

async function runHeightModelRequest(
  ai: GoogleGenAI,
  primaryImage: NormalizedScanImage,
  thinkingLevel: 'minimal' | 'low'
): Promise<HeightEstimateOutput> {
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: [
      {
        type: 'image' as const,
        mime_type: primaryImage.mimeType,
        data: primaryImage.base64,
      },
      {
        type: 'text' as const,
        text: 'Output vertical landmarks (0..1000), shoe sole cm, optional same-plane reference anchor, direct_estimate_cm, and detected_department as JSON.',
      },
    ],
    system_instruction: HEIGHT_ESTIMATE_SYSTEM,
    generation_config: {
      thinking_level: thinkingLevel,
      seed: 42,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: HEIGHT_ESTIMATE_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Height estimator returned an empty response.');
  }
  const parsed = JSON.parse(rawText) as HeightLandmarkPayload;
  return calibrateHeightFromLandmarks(parsed);
}

async function callGeminiHeightEstimate(
  ai: GoogleGenAI,
  images: NormalizedScanImage[]
): Promise<HeightEstimateOutput> {
  // Only the single best front photo is needed — cuts latency & vision tokens dramatically
  const primaryImage = images.find((img) => img.angle === 'front') ?? images[0];
  try {
    return await runHeightModelRequest(ai, primaryImage, 'minimal');
  } catch {
    return await runHeightModelRequest(ai, primaryImage, 'low');
  }
}

async function callGeminiFitScan(
  ai: GoogleGenAI,
  images: NormalizedScanImage[],
  heightCm: number | null,
  weightKg: number | null,
  trouserWaistInches: number | null,
  userBuild: FrameSomatotype | null,
  department: string,
  preference: string,
  anchors: EmpiricalAnchorSummary
): Promise<CalibratedScanOutput> {
  const angleSummary = images.map((img, i) => `Photo ${i + 1}: ${img.angle}`).join(', ');
  const heightLine =
    heightCm !== null && heightCm > 0
      ? `- Height (user anchor): ${heightCm} cm`
      : `- Height: not provided — estimate barefoot standing height carefully from photo proportions`;
  const bmiLine =
    weightKg && heightCm && heightCm > 0
      ? `- Weight: ${weightKg} kg (BMI ${(weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)})`
      : weightKg
        ? `- Weight: ${weightKg} kg`
        : `- Weight: not provided`;

  const trouserEaseCm = department === 'Women' ? 0.5 : 1.4;
  const trouserLine =
    trouserWaistInches !== null
      ? `- Trouser Waist Tag: W${trouserWaistInches}" (~${(trouserWaistInches * 2.54 + trouserEaseCm).toFixed(1)} cm body waist)`
      : `- Trouser Waist Tag: none`;

  const buildLine = userBuild
    ? `- Frame build: ${userBuild.replace(/_/g, ' ')}`
    : `- Frame build: auto-detect`;

  const consensusBits: string[] = [];
  if (anchors.consensus.chest !== null) consensusBits.push(`Chest ~${anchors.consensus.chest} cm`);
  if (anchors.consensus.waist !== null) consensusBits.push(`Waist ~${anchors.consensus.waist} cm`);
  if (anchors.consensus.hips !== null) consensusBits.push(`Hips ~${anchors.consensus.hips} cm`);

  const promptText = [
    `Measure ${images.length} photo${images.length > 1 ? 's' : ''} (${angleSummary}) for APTUM Fit Profile:`,
    heightLine,
    bmiLine,
    trouserLine,
    buildLine,
    `- Department: ${department} | Preference: ${preference}`,
    anchors.lines.length > 0 ? `- Brand anchors:\n${anchors.lines.join('\n')}` : null,
    consensusBits.length > 0 ? `- Anchor consensus: ${consensusBits.join(', ')}` : null,
    `Return valid JSON matching the schema.`,
  ]
    .filter(Boolean)
    .join('\n');

  const inputBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [
    ...images.map((img) => ({
      type: 'image' as const,
      mime_type: img.mimeType,
      data: img.base64,
    })),
    {
      type: 'text' as const,
      text: promptText,
    },
  ];

  const runFitScanModel = async (
    thinkingLevel: 'low' | 'minimal'
  ): Promise<CalibratedScanOutput> => {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: inputBlocks,
      system_instruction: SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: thinkingLevel,
        seed: 42,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: FIT_SCAN_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('Model returned an empty response.');
    }

    const parsed = JSON.parse(rawText) as RawVisionEstimate;
    return calibrateVisionEstimate(parsed, {
      imagesCount: images.length,
      heightCm,
      weightKg,
      trouserWaistInches,
      userBuild,
      department,
      preference,
      anchors,
    });
  };

  try {
    return await runFitScanModel('low');
  } catch {
    return await runFitScanModel('minimal');
  }
}

function normalizeIncomingImages(body: AiFitScanPayload): {
  images: NormalizedScanImage[];
  error?: string;
} {
  const rawList: IncomingScanImage[] = [];

  if (Array.isArray(body.images) && body.images.length > 0) {
    if (body.images.length > 3) {
      return { images: [], error: 'You can upload up to 3 photos per scan.' };
    }
    for (const item of body.images) {
      if (item && typeof item === 'object') {
        rawList.push(item as IncomingScanImage);
      }
    }
  } else if (typeof body.imageBase64 === 'string') {
    rawList.push({
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
      angle: 'front',
    });
  }

  if (rawList.length === 0) {
    return { images: [], error: 'Please upload or capture a photo first.' };
  }

  const normalized: NormalizedScanImage[] = [];
  let totalBase64Len = 0;

  for (const item of rawList) {
    if (typeof item.imageBase64 !== 'string' || item.imageBase64.trim().length < 32) {
      return { images: [], error: 'One of the uploaded photos is empty or invalid.' };
    }
    const rawMime = typeof item.mimeType === 'string' ? item.mimeType.toLowerCase().trim() : '';
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      return { images: [], error: 'Supported photo formats are JPEG, PNG, and WebP.' };
    }
    const cleanBase64 = item.imageBase64
      .replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      .trim();
    totalBase64Len += cleanBase64.length;
    if (totalBase64Len > 14_000_000) {
      return {
        images: [],
        error: 'Combined photos are too large. Please keep each photo compact.',
      };
    }
    const angle =
      typeof item.angle === 'string' && ALLOWED_ANGLES.has(item.angle)
        ? item.angle
        : normalized.length === 0
          ? 'front'
          : normalized.length === 1
            ? 'side'
            : 'full';
    const parseDim = (val: unknown): number | undefined => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 64 && n <= 8192 ? Math.round(n) : undefined;
    };
    const width = parseDim(item.width);
    const height = parseDim(item.height);
    normalized.push({
      base64: cleanBase64,
      mimeType: rawMime,
      angle,
      ...(width && height ? { width, height } : {}),
    });
  }

  return { images: normalized };
}

interface AiStylistOutput {
  headline: string;
  bestPieces: Array<{
    name: string;
    category: 'top' | 'bottom' | 'outerwear';
    why: string;
    cutTag: string;
  }>;
  colorPalette: Array<{
    name: string;
    hex: string;
    role: 'core' | 'accent' | 'neutral';
  }>;
  elevateFormula: {
    title: string;
    top: string;
    bottom: string;
    layerOrShoe: string;
    stylingTip: string;
  };
}

const ALLOWED_STYLE_VIBES = new Set([
  'minimalist',
  'streetwear',
  'smart-casual',
  'old-money',
  'athletic',
]);
const ALLOWED_OCCASIONS = new Set(['everyday', 'date', 'office', 'event', 'gym']);

const AI_STYLIST_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    bestPieces: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string', enum: ['top', 'bottom', 'outerwear'] },
          why: { type: 'string' },
          cutTag: { type: 'string' },
        },
        required: ['name', 'category', 'why', 'cutTag'],
      },
    },
    colorPalette: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          hex: { type: 'string' },
          role: { type: 'string', enum: ['core', 'accent', 'neutral'] },
        },
        required: ['name', 'hex', 'role'],
      },
    },
    elevateFormula: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        top: { type: 'string' },
        bottom: { type: 'string' },
        layerOrShoe: { type: 'string' },
        stylingTip: { type: 'string' },
      },
      required: ['title', 'top', 'bottom', 'layerOrShoe', 'stylingTip'],
    },
  },
  required: ['headline', 'bestPieces', 'colorPalette', 'elevateFormula'],
};

const AI_STYLIST_SYSTEM = `You are a friendly, everyday personal stylist. Keep every single word simple, clear, and easy to skim.
Rules:
- Use plain everyday clothing names ONLY (examples: "Fitted Polo", "Boxy Tee", "Relaxed Chinos", "Straight Pants", "Baggy Jeans", "Cropped Jacket", "Oxford Shirt").
- NEVER include brand names, clothing sizes, GSM weights, or technical fabric jargon (no "260gsm", "selvedge", "fine-gauge", "hopsack", "Uniqlo XS", etc.).
- bestPieces: exactly 3 items (1 top, 1 bottom, 1 outerwear). Keep "why" to 1 short friendly sentence (<= 12 words) explaining why it suits their body shape.
- colorPalette: 4 or 5 simple easy-to-wear colors with short 1–2 word names (e.g. "Black", "Cream", "Navy", "Olive", "Charcoal") and valid #RRGGBB hex codes.
- elevateFormula: 1 simple outfit combo (top, bottom, layerOrShoe — 2 to 5 words each) plus 1 short stylingTip (<= 14 words).
- headline: 1 crisp sentence (<= 12 words).`;

async function callGeminiAiStylist(
  ai: GoogleGenAI,
  payload: {
    department: string;
    height: number;
    chest: number;
    waist: number;
    hip: number;
    shoulderWidth: number;
    inseam: number;
    torsoLength: number;
    fitPreference: string;
    shoulderToWaist: number;
    torsoToInseam: number;
    hipToWaist: number;
    styleVibe: string;
    occasion: string;
  }
): Promise<AiStylistOutput> {
  const prompt = [
    `Suggest a simple, flattering outfit guide for this shopper:`,
    `- Department: ${payload.department} | Fit preference: ${payload.fitPreference}`,
    `- Body proportions (cm): Height ${payload.height}, Chest ${payload.chest}, Waist ${payload.waist}, Hip ${payload.hip}, Shoulder ${payload.shoulderWidth}, Torso ${payload.torsoLength}, Inseam ${payload.inseam}`,
    `- Ratios: Shoulder/Waist ${payload.shoulderToWaist}, Torso/Inseam ${payload.torsoToInseam}, Hip/Waist ${payload.hipToWaist}`,
    `- Style: ${payload.styleVibe} | Occasion: ${payload.occasion}`,
    `Return valid JSON matching the exact schema.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    system_instruction: AI_STYLIST_SYSTEM,
    generation_config: {
      thinking_level: 'low',
      seed: 42,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: AI_STYLIST_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Stylist returned an empty response.');
  }

  const parsed = JSON.parse(rawText) as AiStylistOutput;
  const safeHex = (hex: unknown, fallback: string) =>
    typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim() : fallback;

  return {
    headline:
      typeof parsed.headline === 'string' && parsed.headline.trim()
        ? parsed.headline.trim().slice(0, 120)
        : 'Simple pieces tailored to your shape.',
    bestPieces: Array.isArray(parsed.bestPieces)
      ? parsed.bestPieces.slice(0, 3).map((p) => ({
          name: String(p.name || 'Boxy Tee').slice(0, 48),
          category:
            p.category === 'bottom' || p.category === 'outerwear' ? p.category : 'top',
          why: String(p.why || 'Balances your proportions cleanly.').slice(0, 120),
          cutTag: String(p.cutTag || 'Balanced Fit').slice(0, 28),
        }))
      : [],
    colorPalette: Array.isArray(parsed.colorPalette)
      ? parsed.colorPalette.slice(0, 5).map((c, idx) => ({
          name: String(c.name || `Color ${idx + 1}`).slice(0, 24),
          hex: safeHex(c.hex, '#2c3539'),
          role: c.role === 'accent' || c.role === 'neutral' ? c.role : 'core',
        }))
      : [],
    elevateFormula: {
      title: String(parsed.elevateFormula?.title || 'Simple Outfit Combo').slice(0, 48),
      top: String(parsed.elevateFormula?.top || 'Relaxed Tee').slice(0, 64),
      bottom: String(parsed.elevateFormula?.bottom || 'Straight Pants').slice(0, 64),
      layerOrShoe: String(parsed.elevateFormula?.layerOrShoe || 'Cropped Jacket + White Sneakers').slice(0, 80),
      stylingTip: String(
        parsed.elevateFormula?.stylingTip || 'Keep the top hem near your hip bone.'
      ).slice(0, 120),
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));
  app.use((req, res, next) => {
    if (req.path === '/sw.js') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
    next();
  });

  // Privacy-safe stability layer: bounded LRU cache (SHA-256 digest -> numeric output only, zero photos),
  // in-flight request coalescing during traffic spikes, and per-client burst debouncing.
  const fitScanStability = new FitScanStabilityLayer<CalibratedScanOutput>({
    maxEntries: 128,
    ttlMs: 20 * 60 * 1000,
    debounceMs: 1_200,
    rateWindowMs: 60 * 1000,
    maxRequestsPerWindow: 12,
  });

  const heightEstimateStability = new FitScanStabilityLayer<HeightEstimateOutput>({
    maxEntries: 128,
    ttlMs: 20 * 60 * 1000,
    debounceMs: 800,
    rateWindowMs: 60 * 1000,
    maxRequestsPerWindow: 18,
  });

  const stylistStability = new FitScanStabilityLayer<AiStylistOutput>({
    maxEntries: 160,
    ttlMs: 30 * 60 * 1000,
    debounceMs: 500,
    rateWindowMs: 60 * 1000,
    maxRequestsPerWindow: 20,
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'aptum-server',
      model: 'gemini-3.5-flash-lite',
      aiConfigured: Boolean(resolveGeminiApiKey()),
    });
  });

  app.post('/api/ai-estimate-height', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AiFitScanPayload;
      const { images, error: imageError } = normalizeIncomingImages(body);
      if (imageError || images.length === 0) {
        res.status(400).json({ error: imageError || 'Please upload or capture a photo first.' });
        return;
      }

      const hasher = crypto.createHash('sha256');
      for (const img of images) {
        hasher.update(img.angle);
        hasher.update(img.base64);
      }
      const cacheDigest = hasher.digest('hex');
      const clientKey = String(req.ip || req.socket?.remoteAddress || 'unknown');

      const outcome = await heightEstimateStability.execute(cacheDigest, clientKey, async () => {
        const ai = getGeminiClient();
        if (!ai) {
          const configErr = new Error(
            'APTUM AI is not configured yet because GEMINI_API_KEY is missing in Settings > Secrets.'
          ) as Error & { status?: number };
          configErr.status = 503;
          throw configErr;
        }
        return callGeminiHeightEstimate(ai, images);
      });

      if (!outcome.ok) {
        res.setHeader('Retry-After', String(Math.ceil(outcome.retryAfterMs / 1000)));
        res.status(outcome.status).json({
          error: outcome.message,
          debounced: outcome.reason === 'debounced',
          retryAfterMs: outcome.retryAfterMs,
        });
        return;
      }

      res.json({
        ok: true,
        estimated_height_cm: outcome.value.estimated_height_cm,
        detected_department: outcome.value.detected_department,
        confidence: outcome.value.confidence,
        note: outcome.value.note,
        cached: outcome.source === 'cache',
      });
    } catch (err) {
      const { status, message } = parseErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai-fit-scan', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AiFitScanPayload;
      const { images, error: imageError } = normalizeIncomingImages(body);
      if (imageError || images.length === 0) {
        res.status(400).json({ error: imageError || 'Please upload or capture a photo first.' });
        return;
      }

      let heightCm: number | null = null;
      if (body.heightCm !== undefined && body.heightCm !== null && body.heightCm !== '') {
        const parsedHeight = Number(body.heightCm);
        if (!Number.isFinite(parsedHeight) || parsedHeight < 120 || parsedHeight > 230) {
          res.status(400).json({
            error: 'Please enter a valid height between 120 cm and 230 cm (or leave blank for AI estimation).',
          });
          return;
        }
        heightCm = parsedHeight;
      }

      let weightKg: number | null = null;
      if (body.weightKg !== undefined && body.weightKg !== null && body.weightKg !== '') {
        const parsedWeight = Number(body.weightKg);
        if (!Number.isFinite(parsedWeight) || parsedWeight < 30 || parsedWeight > 220) {
          res.status(400).json({ error: 'Weight must be between 30 kg and 220 kg.' });
          return;
        }
        weightKg = parsedWeight;
      }

      let trouserWaistInches: number | null = null;
      if (
        body.trouserWaistInches !== undefined &&
        body.trouserWaistInches !== null &&
        body.trouserWaistInches !== ''
      ) {
        const parsedTrouser = Number(body.trouserWaistInches);
        if (!Number.isFinite(parsedTrouser) || parsedTrouser < 22 || parsedTrouser > 46) {
          res.status(400).json({ error: 'Trouser waist tag must be between 22 and 46 inches.' });
          return;
        }
        trouserWaistInches = parsedTrouser;
      }

      const userBuild: FrameSomatotype | null =
        typeof body.userBuild === 'string' && ALLOWED_BUILDS.has(body.userBuild as FrameSomatotype)
          ? (body.userBuild as FrameSomatotype)
          : null;

      const department =
        typeof body.department === 'string' && ALLOWED_DEPARTMENTS.has(body.department)
          ? body.department
          : 'Auto';
      const preference =
        typeof body.preference === 'string' && ALLOWED_PREFERENCES.has(body.preference)
          ? body.preference
          : 'regular';

      const anchors = triangulateBrandAnchors(
        body.knownBrandRef,
        body.knownBrandRefs,
        body.fitFeedbackHistory,
        department
      );

      // Check privacy-safe SHA-256 cache before calling Gemini (avoids duplicate API spend)
      const hasher = crypto.createHash('sha256');
      hasher.update(
        JSON.stringify({
          heightCm,
          weightKg,
          trouserWaistInches,
          userBuild,
          department,
          preference,
          anchors: anchors.consensus,
          angles: images.map((i) => i.angle),
          dims: images.map((i) => [i.width ?? 0, i.height ?? 0]),
        })
      );
      for (const img of images) {
        hasher.update(img.base64);
      }
      const cacheDigest = hasher.digest('hex');
      const clientKey = String(req.ip || req.socket?.remoteAddress || 'unknown');

      // Execute through the stability layer: LRU cache hit -> in-flight coalescing -> debounce/burst guard -> Gemini API
      const outcome = await fitScanStability.execute(cacheDigest, clientKey, async () => {
        const ai = getGeminiClient();
        if (!ai) {
          const configErr = new Error(
            'APTUM AI Fit Scan is not configured yet because GEMINI_API_KEY is missing in Settings > Secrets.'
          ) as Error & { status?: number };
          configErr.status = 503;
          throw configErr;
        }
        return callGeminiFitScan(
          ai,
          images,
          heightCm,
          weightKg,
          trouserWaistInches,
          userBuild,
          department,
          preference,
          anchors
        );
      });

      if (!outcome.ok) {
        res.setHeader('Retry-After', String(Math.ceil(outcome.retryAfterMs / 1000)));
        res.status(outcome.status).json({
          error: outcome.message,
          debounced: outcome.reason === 'debounced',
          retryAfterMs: outcome.retryAfterMs,
        });
        return;
      }

      res.json({
        ok: true,
        scan: outcome.value,
        cached: outcome.source === 'cache',
        coalesced: outcome.source === 'coalesced',
      });
    } catch (err) {
      const { status, message } = parseErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai-stylist', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        lock?: Record<string, unknown>;
        ratios?: Record<string, unknown>;
        styleVibe?: unknown;
        occasion?: unknown;
      };

      const lock = body.lock && typeof body.lock === 'object' ? body.lock : {};
      const ratios = body.ratios && typeof body.ratios === 'object' ? body.ratios : {};
      const clampNum = (val: unknown, min: number, max: number, fallback: number): number => {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
      };

      const department =
        typeof lock.department === 'string' && ALLOWED_DEPARTMENTS.has(lock.department)
          ? lock.department
          : 'Unisex';
      const rawPref = typeof lock.fitPreference === 'string' ? lock.fitPreference : 'regular';
      const fitPreference =
        rawPref === 'slim' || rawPref === 'regular' || rawPref === 'relaxed' || rawPref === 'oversized'
          ? rawPref
          : 'regular';

      const styleVibe =
        typeof body.styleVibe === 'string' && ALLOWED_STYLE_VIBES.has(body.styleVibe)
          ? body.styleVibe
          : 'minimalist';
      const occasion =
        typeof body.occasion === 'string' && ALLOWED_OCCASIONS.has(body.occasion)
          ? body.occasion
          : 'everyday';

      const cleanPayload = {
        department,
        height: clampNum(lock.height, 135, 215, 172),
        chest: clampNum(lock.chest, 68, 145, 93),
        waist: clampNum(lock.waist, 52, 138, 78),
        hip: clampNum(lock.hip, 72, 145, 95),
        shoulderWidth: clampNum(lock.shoulderWidth, 32, 58, 43),
        inseam: clampNum(lock.inseam, 58, 98, 77),
        torsoLength: clampNum(lock.torsoLength, 38, 62, 51),
        fitPreference,
        shoulderToWaist: clampNum(ratios.shoulderToWaist, 0.35, 0.9, 0.55),
        torsoToInseam: clampNum(ratios.torsoToInseam, 0.45, 0.95, 0.67),
        hipToWaist: clampNum(ratios.hipToWaist, 0.85, 1.75, 1.22),
        styleVibe,
        occasion,
      };

      const cacheDigest = crypto
        .createHash('sha256')
        .update(JSON.stringify(cleanPayload))
        .digest('hex');
      const clientKey = String(req.ip || req.socket?.remoteAddress || 'unknown');

      const outcome = await stylistStability.execute(cacheDigest, clientKey, async () => {
        const ai = getGeminiClient();
        if (!ai) {
          const configErr = new Error(
            'APTUM AI Stylist is not configured yet because GEMINI_API_KEY is missing.'
          ) as Error & { status?: number };
          configErr.status = 503;
          throw configErr;
        }
        return callGeminiAiStylist(ai, cleanPayload);
      });

      if (!outcome.ok) {
        res.setHeader('Retry-After', String(Math.ceil(outcome.retryAfterMs / 1000)));
        res.status(outcome.status).json({
          error: outcome.message,
          debounced: outcome.reason === 'debounced',
          retryAfterMs: outcome.retryAfterMs,
        });
        return;
      }

      res.json({
        ok: true,
        blueprint: outcome.value,
        cached: outcome.source === 'cache',
      });
    } catch (err) {
      const { status, message } = parseErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/check-item-chart', async (req, res) => {
    await handleCheckItemChart(req, res);
  });

  app.post('/api/check-item-link', async (req, res) => {
    await handleCheckItemLink(req, res);
  });

  const serveProductionDist = () => {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  };

  if (process.env.NODE_ENV !== 'production') {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: 'spa',
      });
      // HMR is disabled in preview; provide Vite's CSS/hot-context exports without opening a dead HMR WebSocket
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
      });
      app.use(vite.middlewares);
    } catch (err) {
      const distIndex = path.resolve(__dirname, 'dist', 'index.html');
      if (fs.existsSync(distIndex)) {
        serveProductionDist();
      } else {
        throw err;
      }
    }
  } else {
    serveProductionDist();
  }

  app.listen(PORT, HOST, () => {
    console.log(`APTUM server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start APTUM server:', err);
  process.exit(1);
});

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  calibrateVisionEstimate,
  triangulateBrandAnchors,
  type CalibratedScanOutput,
  type EmpiricalAnchorSummary,
  type FrameSomatotype,
  type KnownBrandInput,
  type RawVisionEstimate,
} from './src/lib/aptumAnthropometrics.ts';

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
}

interface NormalizedScanImage {
  base64: string;
  mimeType: string;
  angle: string;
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

const SYSTEM_INSTRUCTION = `APTUM Apparel Photogrammetry AI. Output physical snug ISO 8559 tape readings (zero Western-average bias):
- Estimate barefoot standing height in cm (estimated_height_cm) from head-to-toe proportions and camera framing.
- Chest/bust: level at fullest chest; chest_width_cm strictly INSIDE armpit creases (never include arms/sleeves).
- Waist: narrowest torso crease (~2 cm above navel), not belt level.
- Hips: fullest seat with trouser pocket flare stripped out (lean men hips sit only +7–10 cm above waist).
- Inseam: ~44–44.5% barefoot height (subtract shoe sole if worn).
- Depth ratio b/a: lean_slim 0.60–0.65; athletic_taper 0.70–0.74; balanced 0.69–0.73; broad/curvy 0.74–0.82.
- Side photo: populate estimated_side_depths_cm (2b) ONLY if side photo provided, else 0.
- Deduct clothing drape (fitted 2.5–4 cm, regular 4.5–7.5 cm, loose 7.5–13 cm, heavy 9–14 cm). Keep detected_build <= 3 words and quality_feedback <= 12 words.`;

async function callGeminiFitScan(
  ai: GoogleGenAI,
  images: NormalizedScanImage[],
  heightCm: number,
  weightKg: number | null,
  trouserWaistInches: number | null,
  userBuild: FrameSomatotype | null,
  department: string,
  preference: string,
  anchors: EmpiricalAnchorSummary
): Promise<CalibratedScanOutput> {
  const angleSummary = images.map((img, i) => `Photo ${i + 1}: ${img.angle}`).join(', ');
  const bmiLine =
    weightKg && heightCm > 0
      ? `- Weight: ${weightKg} kg (BMI ${(weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)})`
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
    `- Height (anchor): ${heightCm} cm`,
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

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: 'models/gemini-3.5-flash-lite',
        input: inputBlocks,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          temperature: 0.1,
          max_output_tokens: 450,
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
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ECONNRESET');
      if (attempt === 0 && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 650));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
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
    normalized.push({ base64: cleanBase64, mimeType: rawMime, angle });
  }

  return { images: normalized };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  // Privacy-safe server-side dedupe cache: stores ONLY one-way SHA-256 hash + numeric measurements (zero photos)
  const SERVER_SCAN_CACHE = new Map<string, { scan: CalibratedScanOutput; expiresAt: number }>();
  const IP_WINDOW_HITS = new Map<string, number[]>();
  const CACHE_TTL_MS = 15 * 60 * 1000;
  const MAX_CACHE_ENTRIES = 80;
  const RATE_WINDOW_MS = 60 * 1000;
  const MAX_REQUESTS_PER_MIN = 10;

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'aptum-server',
      model: 'models/gemini-3.5-flash-lite',
      aiConfigured: Boolean(resolveGeminiApiKey()),
    });
  });

  app.post('/api/ai-fit-scan', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AiFitScanPayload;
      const { images, error: imageError } = normalizeIncomingImages(body);
      if (imageError || images.length === 0) {
        res.status(400).json({ error: imageError || 'Please upload or capture a photo first.' });
        return;
      }

      const heightCm = Number(body.heightCm);
      if (!Number.isFinite(heightCm) || heightCm < 120 || heightCm > 230) {
        res.status(400).json({
          error: 'Please enter a valid height between 120 cm and 230 cm as a scale anchor.',
        });
        return;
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
        })
      );
      for (const img of images) {
        hasher.update(img.base64);
      }
      const cacheDigest = hasher.digest('hex');
      const now = Date.now();
      const cachedHit = SERVER_SCAN_CACHE.get(cacheDigest);
      if (cachedHit && cachedHit.expiresAt > now) {
        res.json({ ok: true, scan: cachedHit.scan, cached: true });
        return;
      }

      // Per-IP burst protection to prevent accidental rapid API spend
      const ipKey = String(req.ip || req.socket?.remoteAddress || 'unknown');
      const recentHits = (IP_WINDOW_HITS.get(ipKey) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
      if (recentHits.length >= MAX_REQUESTS_PER_MIN) {
        res.status(429).json({
          error: 'Too many scan requests in a short window. Please wait a moment and try again.',
        });
        return;
      }
      recentHits.push(now);
      IP_WINDOW_HITS.set(ipKey, recentHits);

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'APTUM AI Fit Scan is not configured yet because GEMINI_API_KEY is missing in Settings > Secrets.',
        });
        return;
      }

      const scan = await callGeminiFitScan(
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

      if (SERVER_SCAN_CACHE.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = SERVER_SCAN_CACHE.keys().next().value;
        if (oldestKey) SERVER_SCAN_CACHE.delete(oldestKey);
      }
      SERVER_SCAN_CACHE.set(cacheDigest, { scan, expiresAt: now + CACHE_TTL_MS });

      res.json({ ok: true, scan });
    } catch (err) {
      const { status, message } = parseErrorStatus(err);
      res.status(status).json({ error: message });
    }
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
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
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

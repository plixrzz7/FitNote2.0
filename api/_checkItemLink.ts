import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI } from '@google/genai';

export type LinkApiRequest = IncomingMessage & { body?: unknown };
export type LinkApiResponse = ServerResponse;

const ALLOWED_CUTS = new Set([
  'regular',
  'boxy',
  'slim',
  'oversized',
  'asian_cut',
  'cropped',
]);

const ALLOWED_SCALE_SOURCES = new Set([
  'product_garment_chart',
  'brand_size_guide',
  'visual_or_cut_only',
]);

const ALLOWED_CATEGORIES = new Set(['top', 'bottom', 'outerwear', 'dress']);
const ALLOWED_DEPARTMENTS = new Set(['Men', 'Women', 'Unisex']);

export type LinkMeasurementType = 'garment' | 'body' | 'height_weight';
export type LinkGarmentCategory = 'top' | 'bottom' | 'outerwear' | 'dress';
export type LinkDepartment = 'Men' | 'Women' | 'Unisex';

export interface LinkExtractedRow {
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

export interface CheckItemLinkResponse {
  ok: true;
  brandName: string;
  productTitle: string;
  garmentCategory: LinkGarmentCategory;
  department: LinkDepartment;
  garmentCut: string;
  scaleSource: 'product_garment_chart' | 'brand_size_guide' | 'visual_or_cut_only';
  measurementType: LinkMeasurementType;
  fitNotes: string;
  rows: LinkExtractedRow[];
  sourceUrl: string;
  cached?: boolean;
}

interface CacheEntry {
  expiresAt: number;
  payload: CheckItemLinkResponse;
}

const LINK_CACHE_TTL_MS = 5 * 60 * 1000;
const LINK_CACHE_MAX = 120;
const linkResultCache = new Map<string, CacheEntry>();

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_HTML_BYTES = 1_800_000;
const MAX_IMAGE_BYTES = 4_000_000;
const MAX_REDIRECTS = 3;

const SIZE_KEYWORDS_RE =
  /\b(size[\s_-]*(?:guide|chart|table|info|spec|dimension|measurement)|sizing|measure(?:ment)?s?|pit[\s-]*to[\s-]*pit|ptp|half[\s-]*chest|chest|bust|width|body[\s-]*length|length|shoulder|waist|hips?|sleeve|inseam|height|weight|kg|lbs?|guide[\s-]*des[\s-]*tailles|tailles?|poitrine|longueur|largeur|gr(?:ö|o)ss?entabelle|tallas?|medidas?|misure)\b|胸围|胸圍|衣长|衣長|肩宽|肩寬|尺码|尺碼|サイズ/i;

const SIZE_LABEL_RE = /\b(XXS|XS|S|M|L|XL|XXL|2XL|3XL|4XL|5XL|EU\s?\d{2}|UK\s?\d{1,2}|US\s?\d{1,2})\b/i;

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

function sendJson(res: LinkApiResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: LinkApiRequest): Promise<Record<string, unknown>> {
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
    if (total > 64 * 1024) {
      const err = new Error('Request payload too large.') as Error & { status?: number };
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return true;
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return true;
  }
  if (host.includes(':') || /^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(host)) {
    return true;
  }
  const tld = host.split('.').pop() || '';
  if (!/^[a-z]{2,24}$/.test(tld)) {
    return true;
  }
  return false;
}

/**
 * Checks whether a resolved IPv4 or IPv6 address belongs to a private,
 * loopback, link-local, metadata, multicast, or otherwise non-public range.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const raw = ip.trim().toLowerCase();
  if (!raw) return true;

  if (raw.startsWith('::ffff:')) {
    const mapped = raw.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isPrivateOrReservedIp(mapped);
    }
  }

  if (net.isIPv4(raw)) {
    const parts = raw.split('.').map((p) => Number.parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 192 && b === 0 && parts[2] === 2) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && parts[2] === 100) return true;
    if (a === 203 && b === 0 && parts[2] === 113) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(raw)) {
    if (raw === '::' || raw === '::1') return true;
    const firstHextet = raw.split(':')[0] || '';
    if (/^(fc|fd)/i.test(firstHextet)) return true;
    if (/^fe[89ab]/i.test(firstHextet)) return true;
    if (/^ff/i.test(firstHextet)) return true;
    if (raw.startsWith('100::')) return true;
    return false;
  }

  return true;
}

/**
 * Validates and normalizes a user-supplied clothing product URL.
 * Rejects non-HTTP(S) schemes, embedded credentials, non-standard ports,
 * IP literals, localhost, and private/internal hostnames.
 */
export function validatePublicProductUrl(rawInput: unknown): {
  ok: true;
  url: string;
  cacheKey: string;
} | {
  ok: false;
  error: string;
} {
  if (typeof rawInput !== 'string') {
    return { ok: false, error: 'Please paste a valid product link.' };
  }
  let candidate = rawInput.trim();
  if (!candidate || candidate.length > 2048) {
    return { ok: false, error: 'Please paste a valid product link.' };
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return { ok: false, error: 'Please paste a full https:// clothing product link.' };
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'That link does not look like a valid web address.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only standard http:// or https:// product links are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Product links cannot contain login credentials.' };
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, error: 'Product links must use standard web ports.' };
  }
  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return { ok: false, error: 'Please paste a public online store product link.' };
  }

  const clean = new URL(parsed.toString());
  clean.hash = '';
  for (const param of [...clean.searchParams.keys()]) {
    if (/^(utm_|fbclid|gclid|igshid|ref|srsltid|_gl)/i.test(param)) {
      clean.searchParams.delete(param);
    }
  }
  const normalizedUrl = clean.toString();
  return {
    ok: true,
    url: normalizedUrl,
    cacheKey: normalizedUrl.toLowerCase(),
  };
}

async function assertResolvesToPublicIp(hostname: string): Promise<boolean> {
  if (isPrivateOrBlockedHostname(hostname)) return false;
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

async function readResponseWithCap(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) {
    const ab = await res.arrayBuffer();
    return Buffer.from(ab.slice(0, maxBytes));
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const remaining = maxBytes - total;
        if (remaining <= 0) break;
        chunks.push(value.byteLength > remaining ? value.subarray(0, remaining) : value);
        total += Math.min(value.byteLength, remaining);
        if (total >= maxBytes) break;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore cancel errors
    }
  }
  return Buffer.concat(chunks);
}

/**
 * Safely fetches a validated public web resource with manual redirect
 * re-validation (hostname + resolved DNS IP check on every hop),
 * timeout, and response size cap.
 */
async function safeFetchPublicResource(
  initialUrl: string,
  options: { timeoutMs: number; maxBytes: number; accept: string }
): Promise<{
  ok: true;
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
} | {
  ok: false;
  status?: number;
}> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const checked = validatePublicProductUrl(currentUrl);
    if (!checked.ok) return { ok: false };

    const parsed = new URL(checked.url);
    const isPublic = await assertResolvesToPublicIp(parsed.hostname);
    if (!isPublic) return { ok: false };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await fetch(checked.url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Accept: options.accept,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          return { ok: false, status: response.status };
        }
        try {
          currentUrl = new URL(location, checked.url).toString();
        } catch {
          return { ok: false, status: response.status };
        }
        continue;
      }

      if (!response.ok) {
        return { ok: false, status: response.status };
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const buffer = await readResponseWithCap(response, options.maxBytes);
      return {
        ok: true,
        finalUrl: checked.url,
        contentType,
        buffer,
      };
    } catch {
      return { ok: false };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&le;/gi, '<=')
    .replace(/&ge;/gi, '>=')
    .replace(/&times;/gi, 'x')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' ';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|dt|dd|section)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Extracts exact product-matched size chart tables embedded by popular Shopify
 * size-chart apps (Avada / Mageplaza `mpSizeChart-script`) in ~5 ms without
 * needing a headless browser.
 */
function extractEmbeddedShopifyAppCharts(html: string): string[] {
  const results: string[] = [];
  const mpMatch = html.match(/<script[^>]*mpSizeChart-script[^>]*>([\s\S]*?)<\/script>/i);
  if (!mpMatch?.[1]) return results;

  try {
    const payload = JSON.parse(mpMatch[1]) as {
      product?: { id?: number | string; title?: string; collections?: Array<number | string> };
      collectionId?: number | string;
      campaignsList?: unknown[];
    };
    const rawList = Array.isArray(payload.campaignsList) ? payload.campaignsList : [];
    const campaigns: Array<Record<string, unknown>> = [];
    for (const item of rawList) {
      if (Array.isArray(item)) {
        for (const sub of item) {
          if (sub && typeof sub === 'object') campaigns.push(sub as Record<string, unknown>);
        }
      } else if (item && typeof item === 'object') {
        campaigns.push(item as Record<string, unknown>);
      }
    }
    if (!campaigns.length) return results;

    const prodIdStr = payload.product?.id != null ? String(payload.product.id) : '';
    const prodTitle = (payload.product?.title || '').toLowerCase();
    const titleWords = prodTitle
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'black', 'white', 'grey', 'gray', 'blue', 'red', 'green', 'beige', 'brown', 'navy', 'olive', 'khaki', 'terracotta', 'cream'].includes(w));

    // Priority 1: exact productId match
    let matched = campaigns.find((c) => {
      if (c.status === false) return false;
      const ids = Array.isArray(c.productIds) ? c.productIds : [];
      return prodIdStr && ids.some((id) => String(id) === prodIdStr);
    });

    // Priority 2: closest campaign name match to product title
    if (!matched && titleWords.length > 0) {
      let bestScore = 0;
      for (const c of campaigns) {
        if (c.status === false) continue;
        const name = typeof c.name === 'string' ? c.name.toLowerCase() : '';
        if (!name) continue;
        const hits = titleWords.filter((w) => name.includes(w)).length;
        if (hits > bestScore) {
          bestScore = hits;
          matched = c;
        }
      }
    }

    if (!matched) return results;

    const configs = Array.isArray(matched.contentConfigs) ? matched.contentConfigs : [];
    const parts: string[] = [];
    if (typeof matched.name === 'string' && matched.name.trim()) {
      parts.push(`[App Size Chart: ${matched.name.trim()}]`);
    }
    for (const cfg of configs) {
      if (!cfg || typeof cfg !== 'object') continue;
      const rec = cfg as Record<string, unknown>;
      if (typeof rec.value === 'string' && rec.value.trim()) {
        const text = stripTags(rec.value).trim();
        if (text) parts.push(text);
      }
      const td = rec.tableData as
        | {
            columns?: Array<{ id?: string; name?: string; order?: number }>;
            rows?: Array<Record<string, unknown>>;
          }
        | undefined;
      if (td && Array.isArray(td.columns) && Array.isArray(td.rows)) {
        const cols = [...td.columns].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        const headerLine = cols.map((c) => (c.name || '').trim() || 'Measure').join(' | ');
        const lines = [headerLine];
        const sortedRows = [...td.rows].sort(
          (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)
        );
        for (const r of sortedRows) {
          const cells = cols.map((c) => {
            const val = c.id ? r[c.id] : '';
            return val != null ? String(val).trim() : '';
          });
          if (cells.some(Boolean)) lines.push(cells.join(' | '));
        }
        parts.push(lines.join('\n'));
      }
    }

    const combined = parts.join('\n').trim();
    if (combined.length > 20) {
      results.push(combined.slice(0, 2600));
    }
  } catch {
    // ignore malformed embedded script JSON
  }

  return results;
}

export interface ExtractedHtmlDigest {
  title: string;
  siteName: string;
  h1: string;
  description: string;
  sizingTablesText: string[];
  sizingSnippets: string[];
  sizeGuideLinks: string[];
  sizeChartImageUrls: string[];
  hasNumericSizingSignal: boolean;
}

/**
 * Extracts product metadata AND all sizing tables/modals/app-charts/links/images
 * directly from raw HTML — preserving `hidden` dialogs, collapsed accordions,
 * Shopify size-chart app JSON, tabs, and `<template>` blocks.
 */
export function extractProductSizingDigest(html: string, baseUrl: string): ExtractedHtmlDigest {
  const getMeta = (attrPattern: RegExp): string => {
    const m = html.match(attrPattern);
    return m?.[1] ? decodeHtmlEntities(m[1]).trim() : '';
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';
  const ogTitle =
    getMeta(/<meta[^>]+(?:property|name)=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    getMeta(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:title["']/i);
  const siteName =
    getMeta(/<meta[^>]+(?:property|name)=["']og:site_name["'][^>]+content=["']([^"']+)["']/i) ||
    getMeta(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:site_name["']/i);
  const description =
    getMeta(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]+content=["']([^"']+)["']/i) ||
    getMeta(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:description|description)["']/i);

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1 = h1Match ? stripTags(h1Match[1]).slice(0, 180) : '';

  // 0) Embedded Shopify size chart app tables (Avada / Mageplaza mpSizeChart)
  const appTables = extractEmbeddedShopifyAppCharts(html);

  // 1) Extract ALL HTML <table> elements (including inside hidden modals/dialogs/tabs!)
  const scoredTables: Array<{ score: number; text: string }> = [];
  const tableRe = /<table\b[^>]*>[\s\S]*?<\/table>/gi;
  let tableMatch: RegExpExecArray | null;
  while ((tableMatch = tableRe.exec(html)) !== null) {
    const rawTable = tableMatch[0];
    const startIdx = tableMatch.index;
    const precedingContext = stripTags(html.slice(Math.max(0, startIdx - 420), startIdx)).slice(-220);

    const rows: string[] = [];
    const trMatches = rawTable.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trMatches.slice(0, 32)) {
      const cells = [...tr.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)]
        .map((c) => stripTags(c[1]).replace(/\n+/g, ' ').trim())
        .filter((c) => c.length > 0);
      if (cells.length > 0) {
        rows.push(cells.join(' | '));
      }
    }
    if (rows.length < 2) continue;

    const tableText = rows.join('\n');
    const combined = `${precedingContext}\n${tableText}`;
    const numCount = (tableText.match(/\b\d{2,3}(?:\.\d+)?\b/g) || []).length;
    if (numCount < 3) continue;

    let score = 0;
    if (SIZE_KEYWORDS_RE.test(combined)) score += 6;
    if (SIZE_LABEL_RE.test(tableText)) score += 4;
    if (/\b(product measurements?|garment measurements?|flat|pit[\s-]*to[\s-]*pit|width)\b/i.test(combined)) {
      score += 6;
    }
    if (/\b(cm|kg|inches?|lbs?|")\b/i.test(combined)) score += 3;
    if (numCount >= 8) score += 2;
    // Prefer metric tables over imperial duplicates when both exist
    if (/\b(cm|kg)\b/i.test(combined) && !/\b(lbs?|inches?)\b/i.test(precedingContext)) {
      score += 2;
    }

    if (score >= 6) {
      const header = precedingContext ? `[Context: ${precedingContext}]\n` : '';
      scoredTables.push({ score, text: `${header}${tableText}`.slice(0, 2600) });
    }
  }
  scoredTables.sort((a, b) => b.score - a.score);
  const sizingTablesText = [...appTables, ...scoredTables.slice(0, 4).map((t) => t.text)].slice(0, 4);

  // 2) Extract sizing snippets from modal/accordion/description text & JSON-LD
  const sizingSnippets: string[] = [];
  const seenSnippets = new Set<string>();

  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRe.exec(html)) !== null) {
    const raw = ldMatch[1].trim();
    if (raw.length > 40 && raw.length < 40000 && /Product|size|chest|length/i.test(raw)) {
      try {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        const desc = typeof obj.description === 'string' ? obj.description : '';
        const name = typeof obj.name === 'string' ? obj.name : '';
        const brandObj = obj.brand as Record<string, unknown> | string | undefined;
        const brand =
          typeof brandObj === 'string'
            ? brandObj
            : typeof brandObj?.name === 'string'
              ? brandObj.name
              : '';
        const piece = [brand && `Brand: ${brand}`, name && `Name: ${name}`, desc && `Desc: ${desc}`]
          .filter(Boolean)
          .join(' | ')
          .slice(0, 900);
        if (piece && !seenSnippets.has(piece)) {
          seenSnippets.add(piece);
          sizingSnippets.push(piece);
        }
      } catch {
        // ignore invalid JSON-LD
      }
    }
  }

  const plainText = stripTags(html);
  const keywordSearchRe =
    /(?:size\s*(?:guide|chart|spec|info|table)|product\s*measurements?|garment\s*measurements?|pit[\s-]*to[\s-]*pit|chest\s*(?:width)?|body\s*length|guide\s*des\s*tailles|尺码|サイズ)/gi;
  let kwMatch: RegExpExecArray | null;
  let snippetChecks = 0;
  while ((kwMatch = keywordSearchRe.exec(plainText)) !== null && snippetChecks < 18) {
    snippetChecks++;
    const start = Math.max(0, kwMatch.index - 80);
    const end = Math.min(plainText.length, kwMatch.index + 820);
    const chunk = plainText.slice(start, end).trim();
    const nums = (chunk.match(/\b\d{2,3}(?:\.\d+)?\b/g) || []).length;
    if (nums >= 3 && (SIZE_LABEL_RE.test(chunk) || /\b(chest|width|length|shoulder|bust|waist|height|weight|cm|kg|in)\b/i.test(chunk))) {
      const dedupKey = chunk.slice(0, 90);
      if (!seenSnippets.has(dedupKey)) {
        seenSnippets.add(dedupKey);
        sizingSnippets.push(chunk);
        if (sizingSnippets.length >= 5) break;
      }
    }
  }

  // Generic embedded script scan for Kiwi/Next.js/Printful/custom JSON charts if no table yet
  if (sizingTablesText.length === 0) {
    const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = scriptRe.exec(html)) !== null) {
      const scriptBody = sMatch[1];
      if (scriptBody.length < 60 || scriptBody.length > 900_000) continue;
      const chartIdx = scriptBody.search(
        /(?:size[_-]?chart|size[_-]?guide|measurements?["']?\s*:|pit[\s-]*to[\s-]*pit|chest_width|body_length)/i
      );
      if (chartIdx === -1) continue;
      const slice = scriptBody
        .slice(Math.max(0, chartIdx - 80), Math.min(scriptBody.length, chartIdx + 1600))
        .replace(/\\n|\\t/g, ' ')
        .replace(/\\"/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
      const nums = (slice.match(/\b\d{2,3}(?:\.\d+)?\b/g) || []).length;
      if (nums >= 4 && SIZE_LABEL_RE.test(slice)) {
        sizingSnippets.push(`[Embedded data]: ${slice}`);
        if (sizingSnippets.length >= 6) break;
      }
    }
  }

  // 3) Collect linked same-origin size-guide pages (e.g. /pages/size-guide)
  const sizeGuideLinks: string[] = [];
  const seenLinks = new Set<string>();
  const linkRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  let baseOrigin = '';
  try {
    baseOrigin = new URL(baseUrl).origin;
  } catch {
    baseOrigin = '';
  }

  while ((linkMatch = linkRe.exec(html)) !== null) {
    const href = decodeHtmlEntities(linkMatch[1]).trim();
    const anchorText = stripTags(linkMatch[2]);
    if (
      /size[\s_-]*(?:guide|chart|table|info|fit)|sizing|guide[\s_-]*des[\s_-]*tailles/i.test(
        `${href} ${anchorText}`
      )
    ) {
      try {
        const resolved = new URL(href, baseUrl);
        if (
          (resolved.protocol === 'https:' || resolved.protocol === 'http:') &&
          resolved.origin === baseOrigin &&
          resolved.toString() !== baseUrl &&
          !seenLinks.has(resolved.toString())
        ) {
          seenLinks.add(resolved.toString());
          sizeGuideLinks.push(resolved.toString());
          if (sizeGuideLinks.length >= 2) break;
        }
      } catch {
        // ignore invalid href
      }
    }
  }

  // 4) Collect candidate size-chart image URLs
  const sizeChartImageUrls: string[] = [];
  const seenImgs = new Set<string>();
  const imgRe = /<img\b[^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRe.exec(html)) !== null) {
    const tag = imgMatch[0];
    const srcMatch =
      tag.match(/\b(?:data-src|src)=["']([^"']+)["']/i) ||
      tag.match(/\bdata-original=["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const rawSrc = decodeHtmlEntities(srcMatch[1]).trim();
    if (!rawSrc || rawSrc.startsWith('data:') || /\.svg(?:\?|$)/i.test(rawSrc)) continue;

    const alt = tag.match(/\balt=["']([^"']*)["']/i)?.[1] || '';
    const nearby = html.slice(Math.max(0, imgMatch.index - 220), imgMatch.index + tag.length + 120);
    if (
      /size[\s_-]*(?:chart|guide|table|spec|measurement)|sizing[\s_-]*chart|measurement[\s_-]*(?:chart|guide)|尺码|サイズ表/i.test(
        `${rawSrc} ${alt} ${nearby}`
      ) &&
      !/logo|icon|badge|avatar|banner/i.test(rawSrc)
    ) {
      try {
        const resolved = new URL(rawSrc, baseUrl);
        if (
          (resolved.protocol === 'https:' || resolved.protocol === 'http:') &&
          !seenImgs.has(resolved.toString())
        ) {
          seenImgs.add(resolved.toString());
          sizeChartImageUrls.push(resolved.toString());
          if (sizeChartImageUrls.length >= 2) break;
        }
      } catch {
        // ignore invalid src
      }
    }
  }

  const hasNumericSizingSignal =
    sizingTablesText.length > 0 ||
    sizingSnippets.some(
      (s) =>
        (s.match(/\b\d{2,3}(?:\.\d+)?\b/g) || []).length >= 4 &&
        SIZE_LABEL_RE.test(s) &&
        /\b(chest|width|length|shoulder|bust|pit|height|weight|cm|kg|in)\b/i.test(s)
    );

  return {
    title: ogTitle || title,
    siteName,
    h1,
    description: description.slice(0, 500),
    sizingTablesText,
    sizingSnippets,
    sizeGuideLinks,
    sizeChartImageUrls,
    hasNumericSizingSignal,
  };
}

async function tryFetchShopifyProductJson(productUrl: string): Promise<string | null> {
  try {
    const parsed = new URL(productUrl);
    const match = parsed.pathname.match(/^(.*\/products\/[^/]+?)(?:\/)?$/i);
    if (!match) return null;
    const jsonUrl = `${parsed.origin}${match[1]}.json`;
    const fetched = await safeFetchPublicResource(jsonUrl, {
      timeoutMs: 2000,
      maxBytes: 300_000,
      accept: 'application/json',
    });
    if (!fetched.ok || !fetched.contentType.includes('json')) return null;
    const data = JSON.parse(fetched.buffer.toString('utf8')) as {
      product?: {
        title?: string;
        vendor?: string;
        body_html?: string;
        images?: Array<{ src?: string; alt?: string | null }>;
      };
    };
    const p = data.product;
    if (!p) return null;
    const bodyHtml = typeof p.body_html === 'string' ? p.body_html : '';
    const extraImages = (p.images ?? [])
      .filter((img) => img?.src && /size|chart|measure/i.test(`${img.src} ${img.alt || ''}`))
      .map((img) => `<img src="${img.src}" alt="${img.alt || 'size chart'}" />`)
      .join('\n');
    return `<html><head><title>${p.title || ''}</title><meta property="og:site_name" content="${p.vendor || ''}"/></head><body><h1>${p.title || ''}</h1>${bodyHtml}${extraImages}</body></html>`;
  } catch {
    return null;
  }
}

function sanitizeNumber(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

function parseRows(rawRows: unknown): LinkExtractedRow[] {
  if (!Array.isArray(rawRows)) return [];
  const parsed = rawRows
    .slice(0, 18)
    .map((entry) => {
      const rec = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const sizeLabel =
        typeof rec.size_label === 'string' && rec.size_label.trim()
          ? rec.size_label.trim().slice(0, 16)
          : '';
      const chestCm = sanitizeNumber(rec.chest_cm, 14, 185);
      const waistCm = sanitizeNumber(rec.waist_cm, 12, 165);
      const hipsCm = sanitizeNumber(rec.hips_cm, 16, 185);
      const lengthCm = sanitizeNumber(rec.length_cm, 18, 165);
      const shoulderCm = sanitizeNumber(rec.shoulder_cm, 13, 78);
      const inseamCm = sanitizeNumber(rec.inseam_cm, 4, 105);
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

  // Deduplicate identical size labels (keep the row with the most numeric measurements)
  const deduped = new Map<string, LinkExtractedRow>();
  const richness = (r: LinkExtractedRow) =>
    [r.chestCm, r.waistCm, r.hipsCm, r.lengthCm, r.shoulderCm, r.inseamCm, r.weightMinKg, r.heightMinCm].filter(
      (v) => v != null
    ).length;

  for (const row of parsed) {
    const key = row.sizeLabel.toUpperCase();
    const existing = deduped.get(key);
    if (!existing || richness(row) > richness(existing)) {
      deduped.set(key, row);
    }
  }
  return Array.from(deduped.values());
}

/**
 * Deterministic physics sanity normalizer:
 * 1) Auto-rescues charts accidentally left in inches (e.g. chest 18–29" + length 25–34").
 * 2) Enforces chart-wide consistency for flat vs full measurements so 3XL/4XL flat widths
 *    (81.5 cm, 86.5 cm) are never misread as full circumferences.
 */
export function normalizeExtractedLinkRows(
  rows: LinkExtractedRow[],
  measurementType: LinkMeasurementType,
  garmentCategory: LinkGarmentCategory
): LinkExtractedRow[] {
  if (!rows.length) return [];

  const round1 = (n: number) => Math.round(n * 10) / 10;

  // Detect unconverted imperial tops/outerwear charts (e.g. flat chest 16-30" & length 22-34")
  const chestValsRaw = rows.map((r) => r.chestCm).filter((v): v is number => v !== null);
  const lengthValsRaw = rows.map((r) => r.lengthCm).filter((v): v is number => v !== null);
  const looksLikeInchTop =
    garmentCategory !== 'bottom' &&
    chestValsRaw.length > 0 &&
    chestValsRaw.every((v) => v >= 14 && v <= 33) &&
    (lengthValsRaw.length === 0 || lengthValsRaw.every((v) => v >= 18 && v <= 38));

  const inchFixed = rows.map((r) => {
    if (!looksLikeInchTop) {
      // Enforce cm bounds for non-inch rows
      return {
        ...r,
        chestCm: r.chestCm !== null && r.chestCm >= 32 ? r.chestCm : null,
        waistCm: r.waistCm != null && r.waistCm >= 24 ? r.waistCm : null,
        hipsCm: r.hipsCm != null && r.hipsCm >= 32 ? r.hipsCm : null,
        lengthCm: r.lengthCm !== null && r.lengthCm >= 25 ? r.lengthCm : null,
        shoulderCm: r.shoulderCm !== null && r.shoulderCm >= 28 ? r.shoulderCm : null,
      };
    }
    return {
      ...r,
      chestCm: r.chestCm !== null ? round1(r.chestCm * 2.54) : null,
      waistCm: r.waistCm != null ? round1(r.waistCm * 2.54) : null,
      hipsCm: r.hipsCm != null ? round1(r.hipsCm * 2.54) : null,
      lengthCm: r.lengthCm !== null ? round1(r.lengthCm * 2.54) : null,
      shoulderCm: r.shoulderCm !== null ? round1(r.shoulderCm * 2.54) : null,
      inseamCm: r.inseamCm != null ? round1(r.inseamCm * 2.54) : null,
    };
  });

  const valid = inchFixed.filter(
    (r) =>
      r.chestCm !== null ||
      r.waistCm != null ||
      r.hipsCm != null ||
      r.lengthCm !== null ||
      r.shoulderCm !== null ||
      r.inseamCm != null ||
      r.weightMinKg != null ||
      r.weightMaxKg != null ||
      r.heightMinCm != null ||
      r.heightMaxCm != null
  );
  if (!valid.length) return [];

  // Chart-wide flat-vs-full consistency so 3XL/4XL rows never flip from flat to full mid-table
  const chests = valid.map((r) => r.chestCm).filter((v): v is number => v !== null);
  const waists = valid.map((r) => r.waistCm).filter((v): v is number => v != null);
  const hips = valid.map((r) => r.hipsCm).filter((v): v is number => v != null);

  const chartChestIsFlat =
    measurementType === 'body'
      ? false
      : chests.length > 0 && chests.filter((v) => v <= 75).length >= Math.ceil(chests.length / 2);
  const chartWaistIsFlat =
    measurementType === 'body'
      ? false
      : waists.length > 0 && waists.filter((v) => v <= 58).length >= Math.ceil(waists.length / 2);
  const chartHipsIsFlat =
    measurementType === 'body'
      ? false
      : hips.length > 0 && hips.filter((v) => v <= 68).length >= Math.ceil(hips.length / 2);

  return valid.map((r) => ({
    ...r,
    chestIsFlat: r.chestCm !== null ? chartChestIsFlat : r.chestIsFlat,
    waistIsFlat: r.waistCm != null ? chartWaistIsFlat : r.waistIsFlat,
    hipsIsFlat: r.hipsCm != null ? chartHipsIsFlat : r.hipsIsFlat,
  }));
}

export function clearLinkResultCache(): void {
  linkResultCache.clear();
}

function putInCache(key: string, payload: CheckItemLinkResponse): void {
  // Never cache empty / visual-only results so retries always re-check live
  if (!payload.rows.length) return;
  if (linkResultCache.size >= LINK_CACHE_MAX) {
    const oldest = linkResultCache.keys().next().value;
    if (oldest) linkResultCache.delete(oldest);
  }
  linkResultCache.set(key, {
    expiresAt: Date.now() + LINK_CACHE_TTL_MS,
    payload,
  });
}

function getFromCache(key: string): CheckItemLinkResponse | null {
  const entry = linkResultCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    linkResultCache.delete(key);
    return null;
  }
  return entry.payload;
}

const RESPONSE_SCHEMA = {
  type: 'object' as const,
  properties: {
    brand_name: { type: 'string' as const },
    product_title: { type: 'string' as const },
    garment_category: { type: 'string' as const },
    department: { type: 'string' as const },
    garment_cut: { type: 'string' as const },
    scale_source: { type: 'string' as const },
    measurement_type: { type: 'string' as const },
    fit_notes: { type: 'string' as const },
    rows: {
      type: 'array' as const,
      items: {
        type: 'object' as const,
        properties: {
          size_label: { type: 'string' as const },
          chest_cm: { type: 'number' as const },
          chest_is_flat: { type: 'boolean' as const },
          waist_cm: { type: 'number' as const },
          waist_is_flat: { type: 'boolean' as const },
          hips_cm: { type: 'number' as const },
          hips_is_flat: { type: 'boolean' as const },
          length_cm: { type: 'number' as const },
          shoulder_cm: { type: 'number' as const },
          inseam_cm: { type: 'number' as const },
          height_min_cm: { type: 'number' as const },
          height_max_cm: { type: 'number' as const },
          weight_min_kg: { type: 'number' as const },
          weight_max_kg: { type: 'number' as const },
        },
        required: ['size_label'],
      },
    },
  },
  required: [
    'brand_name',
    'product_title',
    'garment_category',
    'department',
    'garment_cut',
    'scale_source',
    'measurement_type',
    'fit_notes',
    'rows',
  ],
};

function inferDepartmentFromText(text: string): LinkDepartment {
  if (/\b(women'?s?|ladies|female|girls?|dress|skirt|bra|bodysuit|blouse)\b/i.test(text)) {
    return 'Women';
  }
  if (/\b(men'?s?|male|guys?)\b/i.test(text)) {
    return 'Men';
  }
  return 'Unisex';
}

function inferCategoryFromText(text: string): LinkGarmentCategory {
  if (/\b(dress|gown|jumpsuit|romper|playsuit)\b/i.test(text)) return 'dress';
  if (/\b(pants?|trousers?|jeans?|chinos?|joggers?|shorts?|skirt|leggings?|sweatpants?|cargos?|denim)\b/i.test(text)) {
    return 'bottom';
  }
  if (/\b(jacket|coat|parka|blazer|trench|bomber|windbreaker|puffer|anorak|overshirt)\b/i.test(text)) {
    return 'outerwear';
  }
  return 'top';
}

function buildPayloadFromModelJson(
  rawText: string,
  validatedUrl: string,
  fallbackSiteName?: string,
  fallbackTitle?: string
): CheckItemLinkResponse {
  const parsed = JSON.parse(rawText || '{}') as {
    brand_name?: unknown;
    product_title?: unknown;
    garment_category?: unknown;
    department?: unknown;
    garment_cut?: unknown;
    scale_source?: unknown;
    measurement_type?: unknown;
    fit_notes?: unknown;
    rows?: unknown;
  };

  const brandName =
    typeof parsed.brand_name === 'string' && parsed.brand_name.trim()
      ? parsed.brand_name.trim().slice(0, 60)
      : fallbackSiteName?.trim().slice(0, 60) ||
        new URL(validatedUrl).hostname.replace(/^www\./, '');
  const productTitle =
    typeof parsed.product_title === 'string' && parsed.product_title.trim()
      ? parsed.product_title.trim().slice(0, 120)
      : fallbackTitle?.trim().slice(0, 120) || 'Online Apparel Item';
  const contextStr = `${validatedUrl} ${productTitle} ${fallbackTitle || ''}`;

  const rawRows = parseRows(parsed.rows);
  const rawCut =
    typeof parsed.garment_cut === 'string'
      ? parsed.garment_cut.trim().toLowerCase().replace(/\s+/g, '_')
      : 'regular';
  const garmentCut = ALLOWED_CUTS.has(rawCut) ? rawCut : 'regular';

  const rawCat =
    typeof parsed.garment_category === 'string'
      ? parsed.garment_category.trim().toLowerCase()
      : '';
  let garmentCategory: LinkGarmentCategory = ALLOWED_CATEGORIES.has(rawCat)
    ? (rawCat as LinkGarmentCategory)
    : inferCategoryFromText(contextStr);

  if (
    rawRows.length > 0 &&
    rawRows.every((r) => r.chestCm === null && r.shoulderCm === null) &&
    rawRows.some((r) => r.waistCm != null || r.inseamCm != null)
  ) {
    garmentCategory = 'bottom';
  }

  const rawDept =
    typeof parsed.department === 'string' ? parsed.department.trim().toLowerCase() : '';
  let department: LinkDepartment =
    rawDept === 'men' || rawDept === 'mens' || rawDept === "men's"
      ? 'Men'
      : rawDept === 'women' || rawDept === 'womens' || rawDept === "women's"
        ? 'Women'
        : rawDept === 'unisex'
          ? 'Unisex'
          : inferDepartmentFromText(contextStr);
  if (!ALLOWED_DEPARTMENTS.has(department)) {
    department = 'Unisex';
  }

  const rawSource =
    typeof parsed.scale_source === 'string' ? parsed.scale_source.trim().toLowerCase() : '';
  const scaleSource: CheckItemLinkResponse['scaleSource'] =
    rawRows.length === 0
      ? 'visual_or_cut_only'
      : ALLOWED_SCALE_SOURCES.has(rawSource) && rawSource !== 'visual_or_cut_only'
        ? (rawSource as 'product_garment_chart' | 'brand_size_guide')
        : 'brand_size_guide';

  const rawMeasureType =
    typeof parsed.measurement_type === 'string'
      ? parsed.measurement_type.trim().toLowerCase()
      : '';
  let measurementType: LinkMeasurementType =
    rawMeasureType === 'height_weight'
      ? 'height_weight'
      : rawMeasureType === 'body'
        ? 'body'
        : rawMeasureType === 'garment'
          ? 'garment'
          : scaleSource === 'brand_size_guide'
            ? 'body'
            : 'garment';

  // Auto-detect height_weight if rows only have height/weight ranges and no body/garment cm specs
  if (
    rawRows.length > 0 &&
    rawRows.every(
      (r) =>
        r.chestCm === null &&
        r.waistCm == null &&
        r.hipsCm == null &&
        r.lengthCm === null &&
        r.shoulderCm === null &&
        r.inseamCm == null
    ) &&
    rawRows.some((r) => r.weightMinKg != null || r.weightMaxKg != null || r.heightMinCm != null)
  ) {
    measurementType = 'height_weight';
  } else if (
    rawRows.length > 0 &&
    (rawRows.some((r) => r.chestIsFlat && r.chestCm !== null && r.chestCm <= 75) ||
      rawRows.some((r) => r.waistIsFlat && r.waistCm != null && r.waistCm <= 58))
  ) {
    measurementType = 'garment';
  }

  const rows = normalizeExtractedLinkRows(rawRows, measurementType, garmentCategory);

  const fitNotes =
    typeof parsed.fit_notes === 'string' ? parsed.fit_notes.trim().slice(0, 220) : '';

  return {
    ok: true,
    brandName,
    productTitle,
    garmentCategory,
    department,
    garmentCut,
    scaleSource: rows.length === 0 ? 'visual_or_cut_only' : scaleSource,
    measurementType,
    fitNotes,
    rows,
    sourceUrl: validatedUrl,
  };
}

const DIRECT_EXTRACTION_SYSTEM =
  'You are an expert apparel sizing parser for APTUM. Given extracted HTML metadata and size tables/text from an online clothing product page, output clean, exact JSON in metric (cm / kg).\n' +
  'CRITICAL ACCURACY RULES:\n' +
  '1) Identify garment_category: "top" (tees, shirts, polos, hoodies, sweaters), "outerwear" (jackets, coats, blazers), "bottom" (pants, trousers, jeans, shorts, skirts), or "dress" (dresses, jumpsuits).\n' +
  '2) Identify department: "Men", "Women", or "Unisex".\n' +
  '3) If BOTH a "Product measurements / Garment measurements" table (e.g., flat Width/Chest + Length, or garment Waist/Inseam) AND a "Measure yourself / Body measurements" table are present, ALWAYS extract the "Product / Garment measurements" table and set scale_source="product_garment_chart" and measurement_type="garment".\n' +
  '4) Distinguish flat vs full carefully:\n' +
  '   - Flat half-chest / pit-to-pit / Width / laid-flat Chest (typically 42–88 cm across XS–4XL): put in chest_cm and set chest_is_flat=true, measurement_type="garment".\n' +
  '   - Full garment chest circumference (typically 90–170 cm): put in chest_cm and set chest_is_flat=false, measurement_type="garment".\n' +
  '   - For bottoms/dresses: extract waist_cm (set waist_is_flat=true if flat half-waist 28–58 cm, false if full waist 60–145 cm), hips_cm (hips_is_flat=true if flat 36–68 cm, false if full 80–155 cm), inseam_cm, and outseam/length_cm.\n' +
  '5) If ONLY a body measurement guide ("Measure yourself" / "To fit chest/waist/hips") is present, extract it with measurement_type="body", *_is_flat=false, and scale_source="brand_size_guide". For ranges like "86.5–94", use the midpoint (90.3).\n' +
  '6) If the store ONLY provides a Height × Weight sizing grid/table, summarize each size\'s height_min_cm, height_max_cm, weight_min_kg, weight_max_kg in metric (lbs * 0.4536, ft/in to cm) and set scale_source="brand_size_guide" and measurement_type="height_weight".\n' +
  '7) Convert ALL inches (" or in) to cm by multiplying by 2.54. Round to 1 decimal place. NEVER return unconverted inches.\n' +
  '8) Extract ALL sizes shown (XXS–5XL, numeric waist 26–44, EU/UK/US) without skipping large sizes.\n' +
  '9) Set garment_cut to one of: regular, boxy, slim, oversized, asian_cut, cropped.\n' +
  '10) Give a concise 1-sentence fit_notes summarizing the cut/fabric drape (and mention model height/size if listed on the page).';

async function extractFromDirectDigest(
  ai: GoogleGenAI,
  digest: ExtractedHtmlDigest,
  validatedUrl: string,
  chartImage?: { base64: string; mimeType: string }
): Promise<CheckItemLinkResponse> {
  const selectedTables = digest.sizingTablesText.slice(0, 2);
  const selectedSnippets =
    selectedTables.length > 0
      ? digest.sizingSnippets.slice(0, 2)
      : digest.sizingSnippets.slice(0, 4);

  const textPayload = [
    `URL: ${validatedUrl}`,
    digest.siteName ? `Site/Brand: ${digest.siteName}` : '',
    digest.title ? `Page Title: ${digest.title}` : '',
    digest.h1 ? `Product Heading: ${digest.h1}` : '',
    digest.description ? `Description: ${digest.description}` : '',
    selectedTables.length > 0
      ? `\n--- EXTRACTED SIZE TABLES ---\n${selectedTables.join('\n\n')}`
      : '',
    selectedSnippets.length > 0
      ? `\n--- EXTRACTED SIZING / PRODUCT NOTES ---\n${selectedSnippets.join('\n\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 8500);

  const input = chartImage
    ? [
        {
          type: 'image' as const,
          mime_type: chartImage.mimeType,
          data: chartImage.base64,
        },
        {
          type: 'text' as const,
          text: `Read the size chart from this product page image and combine with the product metadata below:\n\n${textPayload}`,
        },
      ]
    : `Parse the product info and size chart from this extracted page content:\n\n${textPayload}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    store: false,
    generation_config: {
      thinking_level: 'minimal',
    },
    system_instruction: DIRECT_EXTRACTION_SYSTEM,
    input,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RESPONSE_SCHEMA,
    },
  });

  return buildPayloadFromModelJson(
    interaction.output_text?.trim() || '{}',
    validatedUrl,
    digest.siteName,
    digest.h1 || digest.title
  );
}

async function extractViaUrlContext(
  ai: GoogleGenAI,
  validatedUrl: string,
  fallbackDigest?: ExtractedHtmlDigest
): Promise<CheckItemLinkResponse> {
  const hint = fallbackDigest
    ? `\nPage metadata already observed: Brand="${fallbackDigest.siteName}", Title="${fallbackDigest.h1 || fallbackDigest.title}".`
    : '';

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    store: false,
    generation_config: {
      thinking_level: 'minimal',
    },
    tools: [{ type: 'url_context' }],
    system_instruction:
      'You inspect an online clothing product page URL and extract the item details and sizing scale in metric (cm / kg).\n' +
      '1) Identify brand_name, product_title, garment_category (top, bottom, outerwear, dress), department (Men, Women, Unisex), and garment_cut (regular, boxy, slim, oversized, asian_cut, cropped).\n' +
      '2) Extract the full size scale rows (XXS–4XL or numeric waist 26–44) in cm (convert inches by *2.54, lbs by *0.4536):\n' +
      '   - If the page lists finished garment measurements (Chest, Body Width, Half Chest, Pit-to-Pit, Waist, Hips, Body Length, Shoulder Width, Inseam), ALWAYS map "Body Width" / "Half Chest" / "Chest Width" / "Pit-to-Pit" into chest_cm with chest_is_flat=true (never leave chest_cm null on tops/outerwear when width is known), and set scale_source="product_garment_chart" and measurement_type="garment".\n' +
      '   - If the product is from a recognized retail brand (Uniqlo, Zara, H&M, COS, Cotton On, Nike, Adidas, lululemon, Mango, Love Bonito, Carhartt, Stussy, YoungLA, Gymshark, Levi\'s, etc.) whose size chart loads inside a JS modal, return that brand\'s official published size guide rows (XS–XXL) in cm for this department and garment_category — ALWAYS include chest_cm for tops/outerwear/dresses and waist_cm + hips_cm for bottoms/dresses — with scale_source="brand_size_guide" and measurement_type="body" (*_is_flat=false).\n' +
      '   - Only return rows=[] and scale_source="visual_or_cut_only" if no reliable numeric size scale exists.\n' +
      '3) Give a concise 1-sentence fit_notes summarizing cut/sizing behavior.',
    input: `Open and read this clothing product link, then return the brand, product title, category, department, cut, measurement_type, and official size scale in cm: ${validatedUrl}${hint}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RESPONSE_SCHEMA,
    },
  });

  return buildPayloadFromModelJson(
    interaction.output_text?.trim() || '{}',
    validatedUrl,
    fallbackDigest?.siteName,
    fallbackDigest?.h1 || fallbackDigest?.title
  );
}

export async function handleCheckItemLink(
  req: LinkApiRequest,
  res: LinkApiResponse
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
    const validated = validatePublicProductUrl(body.url);
    if (!validated.ok) {
      sendJson(res, 400, { error: validated.error });
      return;
    }

    const forceRefresh = Boolean(body.refresh);
    if (forceRefresh) {
      linkResultCache.delete(validated.cacheKey);
    } else {
      const cached = getFromCache(validated.cacheKey);
      if (cached) {
        sendJson(res, 200, { ...cached, cached: true });
        return;
      }
    }

    const apiKey = resolveApiKey();
    if (!apiKey) {
      sendJson(res, 503, {
        error: 'Live link reader is temporarily unavailable. Try uploading a screenshot of the item or size chart.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    // Stage 1: Fast direct HTML fetch (2.8s cap so Akamai bot-tarpits fail fast) + Shopify product JSON in parallel
    const [pageFetch, shopifyHtml] = await Promise.all([
      safeFetchPublicResource(validated.url, {
        timeoutMs: 2800,
        maxBytes: MAX_HTML_BYTES,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      }),
      tryFetchShopifyProductJson(validated.url),
    ]);

    let digest: ExtractedHtmlDigest | null = null;
    const rawHtmlParts: string[] = [];
    if (pageFetch.ok && /html|xml|text/i.test(pageFetch.contentType)) {
      rawHtmlParts.push(pageFetch.buffer.toString('utf8'));
    }
    if (shopifyHtml) {
      rawHtmlParts.push(shopifyHtml);
    }

    if (rawHtmlParts.length > 0) {
      const combinedHtml = rawHtmlParts.join('\n');
      const effectiveUrl = pageFetch.ok ? pageFetch.finalUrl : validated.url;
      digest = extractProductSizingDigest(combinedHtml, effectiveUrl);

      // Stage 1b: If no inline chart found, follow same-origin linked size-guide page
      if (!digest.hasNumericSizingSignal && digest.sizeGuideLinks.length > 0) {
        const guideFetch = await safeFetchPublicResource(digest.sizeGuideLinks[0], {
          timeoutMs: 2600,
          maxBytes: MAX_HTML_BYTES,
          accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        });
        if (guideFetch.ok && /html|text/i.test(guideFetch.contentType)) {
          const guideDigest = extractProductSizingDigest(
            guideFetch.buffer.toString('utf8'),
            guideFetch.finalUrl
          );
          if (guideDigest.sizingTablesText.length > 0 || guideDigest.sizingSnippets.length > 0) {
            digest = {
              ...digest,
              sizingTablesText: [...digest.sizingTablesText, ...guideDigest.sizingTablesText].slice(0, 4),
              sizingSnippets: [...digest.sizingSnippets, ...guideDigest.sizingSnippets].slice(0, 6),
              sizeChartImageUrls: [
                ...digest.sizeChartImageUrls,
                ...guideDigest.sizeChartImageUrls,
              ].slice(0, 2),
              hasNumericSizingSignal:
                digest.hasNumericSizingSignal || guideDigest.hasNumericSizingSignal,
            };
          }
        }
      }

      // Stage 2A: Fast direct structured extraction via gemini-3.5-flash-lite
      if (digest.hasNumericSizingSignal) {
        const directPayload = await extractFromDirectDigest(ai, digest, validated.url);
        if (directPayload.rows.length > 0) {
          putInCache(validated.cacheKey, directPayload);
          sendJson(res, 200, directPayload);
          return;
        }
      }

      // Stage 2B: Size-chart image OCR via gemini-3.5-flash-lite
      if (digest.sizeChartImageUrls.length > 0) {
        const imgFetch = await safeFetchPublicResource(digest.sizeChartImageUrls[0], {
          timeoutMs: 3000,
          maxBytes: MAX_IMAGE_BYTES,
          accept: 'image/webp,image/png,image/jpeg,*/*;q=0.8',
        });
        if (imgFetch.ok && /^image\/(jpeg|jpg|png|webp)/i.test(imgFetch.contentType)) {
          const mimeType = imgFetch.contentType.split(';')[0].replace('image/jpg', 'image/jpeg');
          const imgPayload = await extractFromDirectDigest(ai, digest, validated.url, {
            base64: imgFetch.buffer.toString('base64'),
            mimeType,
          });
          if (imgPayload.rows.length > 0) {
            putInCache(validated.cacheKey, imgPayload);
            sendJson(res, 200, imgPayload);
            return;
          }
        }
      }
    }

    // Stage 2C: Fallback to Gemini url_context for bot-protected / JS-rendered retailers
    const payload = await extractViaUrlContext(ai, validated.url, digest ?? undefined);
    if (payload.rows.length > 0) {
      putInCache(validated.cacheKey, payload);
    }
    sendJson(res, 200, payload);
  } catch (err) {
    const statusCode =
      (err as { statusCode?: number; status?: number; cause?: { statusCode?: number } })?.statusCode ??
      (err as { status?: number })?.status ??
      (err as { cause?: { statusCode?: number } })?.cause?.statusCode ??
      502;
    if (statusCode === 429) {
      sendJson(res, 429, {
        error: 'Link reader is briefly busy. Wait a moment or upload a screenshot of the item or size chart.',
      });
      return;
    }
    sendJson(res, statusCode >= 400 && statusCode < 600 ? statusCode : 502, {
      error: 'Could not read that product link right now. Try uploading a photo or size chart screenshot instead.',
    });
  }
}

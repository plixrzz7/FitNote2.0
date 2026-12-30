import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
import { CLEANED_IMAGE_OVERRIDES, resolveCleanedImageUrl } from './cleanedImageOverrides';
import {
  evaluateAnyItemFit,
  parsePastedMeasurements,
  pickBestChartRow,
  resolveCheckBodyBaseline,
} from './checkAnyItemEngine';
import {
  clearLinkResultCache,
  extractProductSizingDigest,
  isPrivateOrReservedIp,
  normalizeExtractedLinkRows,
  validatePublicProductUrl,
} from '../../api/_checkItemLink';
import { createFounderSeedDataset } from '../data/fitnoteSeedDataset';
import { createOfficialBrandCharts } from '../data/officialBrandCharts';
import { createSyntheticDemoDataset } from '../data/syntheticDemoDataset';
import {
  SYNTHETIC_DEMO_CSV_SAMPLE,
  commitStagedImportToDataset,
  parseAndValidateImport,
} from './importer';
import {
  cleanFabricText,
  compareBodyProfileToChart,
  compareFlatGarmentWidth,
  convertPriceToCurrency,
  convertToCm,
  evaluateBodyProfileCompatibility,
  formatProductPrice,
  getCurrencyDisplayName,
  getGarmentFitGuidance,
  getPublicSizingStatus,
  sanitizeRetailerUrl,
} from './sizingEngine';
import {
  BRAND_CALIBRATION_SPECS,
  buildFrameStyleAdvice,
  calibrateVisionEstimate,
  computeBmiVolumePrior,
  ramanujanEllipseFromAxes,
  ramanujanEllipsePerimeter,
  triangulateBrandAnchors,
} from './aptumAnthropometrics';
import {
  getAvailableColors,
  resolveActiveColorIndex,
  resolveColorSwatch,
  stepProductColor,
} from './colorSwatches';
import { matchesCatalogQuery, matchesFitCutFilter, searchCatalogProducts } from './catalogSearch';
import { isDirectProductPageUrl, isExactProductDetailUrl } from './retailerLinks';
import {
  CATALOG_GROUP_ORDER,
  compareByAlphabetical,
  getCatalogGroupForCategory,
  getCategoryStyleGuidance,
  scoreProductForProfile,
  sortByPopularityThenAlphabetical,
  sortByStyleThenAlphabetical,
} from './styleRecommendations';
import { getStudioAssetKey, getStudioLookbookImage } from './studioLookbook';
import { FitScanStabilityLayer } from './fitScanCache';
import {
  getNormalizableBrandCharts,
  normalizeBrandChartRows,
  translateBrandSizesToNormalizedProfile,
  validateCheckoutSizeAgainstProfile,
} from './profileNormalization';
import {
  ANTHROPOMETRY_BOUNDS_BY_DEPT,
  FABRIC_EASE_WINDOWS,
  STARTER_BRAND_OFFSET_WEIGHTS,
  STARTER_MODCLOTH_RTR_PRIORS,
  validateAnthropometricProportions,
} from '../data/seedFitBaselines';
import {
  applyFeedbackCalibration,
  getBrandOffset,
  getCrossBrandSizeEquivalents,
  translateSizeAcrossBrands,
} from './brandCalibration';
import {
  buildRealWorldWarnings,
  classifyFabricStretch,
  computeAptumVerdict,
  evaluateGarmentFit,
  normalizeFitPreference,
  resolveTargetEaseRanges,
} from './fitEngine';
import {
  buildSilhouetteProfileSummary,
  calculateBodyRatios,
  evaluateGarmentSilhouette,
} from './silhouetteEngine';
import { buildLocalStyleElevation } from './aiStylist';
import {
  appendFitFeedbackLedgerEntry,
  clearFitFeedbackLedger,
  loadFitFeedbackLedger,
} from './storage';
import { calibrateHeightFromLandmarks } from './heightCalibration';

describe('APTUM Sizing Engine & Audited Multi-Brand Charts', () => {
  it('converts inches to centimetres accurately while rejecting invalid values', () => {
    expect(convertToCm(20, 'in')).toBe(50.8);
    expect(convertToCm(52.35, 'cm')).toBe(52.4);
    expect(() => convertToCm(0, 'cm')).toThrow();
    expect(() => convertToCm(-5, 'in')).toThrow();
  });

  it('rejects unsafe URL schemes and accepts valid http(s) URLs', () => {
    expect(sanitizeRetailerUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeRetailerUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeRetailerUrl('not-a-url')).toBeNull();
    expect(sanitizeRetailerUrl('https://www.uniqlo.com/sg/en/products/E489227-000/01')).toBe(
      'https://www.uniqlo.com/sg/en/products/E489227-000/01'
    );
  });

  it('normalizes fabric spacing glitches cleanly', () => {
    expect(cleanFabricText('95%Cotton,5%Elastane')).toBe('95% Cotton, 5% Elastane');
    expect(cleanFabricText('')).toBe('Fabric details not listed');
  });

  it('matches official UNIQLO Women Rayon Blouse (E489227-000/01) flat-lay width directly', () => {
    const dataset = createFounderSeedDataset();
    const chart = dataset.size_charts.find((c) => c.chart_id === 'chart_uniqlo_489227_000_01')!;
    const result = compareFlatGarmentWidth(chart, dataset.measurements, 52.0);

    expect(result.status).toBe('matched');
    expect(result.is_synthetic_demo).toBe(false);
    expect(result.closest_size).toBe('M');
    expect(result.closest_delta_cm).toBe(0);
    expect(result.approximation_disclosure).toBeUndefined();
    expect(result.rows.map((r) => r.size_label)).toEqual(['XS', 'S', 'M', 'L', 'XL']);
  });

  it('matches official Cotton On (2061186-02) and discloses half-circumference approximation', () => {
    const dataset = createFounderSeedDataset();
    const chart = dataset.size_charts.find((c) => c.chart_id === 'chart_cottonon_2061186_02')!;
    // M bust is 86.0 cm -> 43.0 cm approx flat width
    const result = compareFlatGarmentWidth(chart, dataset.measurements, 43.0);

    expect(result.status).toBe('matched');
    expect(result.closest_size).toBe('M');
    expect(result.closest_delta_cm).toBe(0);
    expect(result.approximation_disclosure).toContain('divided by 2');
  });

  it('matches official Cotton On Body (6340278-02) with XS–L sizes preserved verbatim', () => {
    const dataset = createFounderSeedDataset();
    const chart = dataset.size_charts.find((c) => c.chart_id === 'chart_cottonon_6340278_02')!;
    // S bust is 73.0 cm -> 36.5 cm approx flat width
    const result = compareFlatGarmentWidth(chart, dataset.measurements, 36.5);

    expect(result.status).toBe('matched');
    expect(result.closest_size).toBe('S');
    expect(result.rows.map((r) => r.size_label)).toEqual(['XS', 'S', 'M', 'L']);
  });

  it('strictly abstains on measurement-type mismatch (body chart vs flat-lay garment width)', () => {
    const demo = createSyntheticDemoDataset();
    const bodyChart = demo.size_charts.find((c) => c.chart_id === 'chart_demo_osn_body')!;
    const result = compareFlatGarmentWidth(bodyChart, demo.measurements, 50);

    expect(result.status).toBe('abstained');
    expect(result.abstention_reason).toContain('Measurement-type mismatch');
  });

  it('abstains when reference garment width falls outside verified chart range', () => {
    const dataset = createFounderSeedDataset();
    const chart = dataset.size_charts.find((c) => c.chart_id === 'chart_uniqlo_489227_000_01')!;
    const result = compareFlatGarmentWidth(chart, dataset.measurements, 75);

    expect(result.status).toBe('abstained');
    expect(result.abstention_reason).toContain('outside this chart');
  });

  it('matches body FitProfile only against verified body charts and abstains on garment charts', () => {
    const demo = createSyntheticDemoDataset();
    const bodyChart = demo.size_charts.find((c) => c.chart_id === 'chart_demo_osn_body')!;
    const real = createFounderSeedDataset();
    const garmentChart = real.size_charts.find((c) => c.chart_id === 'chart_uniqlo_489227_000_01')!;
    const profile = {
      profile_id: 'test_1',
      name: 'Test',
      chest_cm: 90,
      waist_cm: 72,
      hips_cm: 96,
      inseam_cm: null,
      preference: 'regular' as const,
      updated_at: '2026-12-21T00:00:00Z',
      local_only_consent: true,
    };

    const bodyOutcome = evaluateBodyProfileCompatibility(bodyChart, demo.measurements, profile);
    expect(bodyOutcome.canCompare).toBe(true);
    expect(bodyOutcome.matchedSize).toBe('M (UK 10)');

    const garmentOutcome = evaluateBodyProfileCompatibility(garmentChart, real.measurements, profile);
    expect(garmentOutcome.canCompare).toBe(false);
  });

  it('derives public sizing status accurately across item-level garment charts and official brand charts', () => {
    const dataset = createFounderSeedDataset();
    const garmentPilotProd = dataset.products.find((p) => p.product_id === 'uniqlo-489227-000-01')!;
    const brandChartProd = dataset.products.find((p) => p.product_id === 'lb-31k6102618')!;
    const ttrProd = dataset.products.find((p) => p.brand_id === 'brand_ttr')!;

    expect(getPublicSizingStatus(garmentPilotProd, dataset.size_charts, dataset.measurements)).toBe('verified_official');
    expect(getPublicSizingStatus(brandChartProd, dataset.size_charts, dataset.measurements)).toBe('verified_official');
    expect(getPublicSizingStatus(ttrProd, dataset.size_charts, dataset.measurements)).toBe('verified_official');
  });

  it('maintains 100% verified sizing coverage, exact single-item PDP URLs, 100% official store image URLs, and 100% per-color photo parity across all 1,259 products', () => {
    const dataset = createFounderSeedDataset();
    expect(dataset.products.length).toBe(1259);
    expect(dataset.brands.length).toBe(50);
    expect(dataset.size_charts.length).toBe(74);
    expect(Object.keys(BRAND_CALIBRATION_SPECS).length).toBe(69);

    expect(formatProductPrice(49.9, 'SGD')).toBe('S$49.90');
    expect(formatProductPrice(68, 'USD')).toBe('S$91.12');
    expect(formatProductPrice(20, 'EUR')).toBe('S$29.00');
    expect(formatProductPrice(120, 'GBP')).toBe('S$204.00');
    expect(formatProductPrice(null, 'SGD')).toBe('Check retailer');

    const ids = new Set<string>();
    const brandIds = new Set(dataset.brands.map((b) => b.brand_id));
    const activeBrands = new Set<string>();
    let verifiedCount = 0;
    let officialPhotoCount = 0;
    let colorSwapCount = 0;

    for (const p of dataset.products) {
      expect(ids.has(p.product_id)).toBe(false);
      ids.add(p.product_id);
      expect(brandIds.has(p.brand_id)).toBe(true);
      activeBrands.add(p.brand_id);
      expect(p.currency).toBe('SGD');
      expect(sanitizeRetailerUrl(p.product_url)).not.toBeNull();
      expect(isDirectProductPageUrl(p.product_url)).toBe(true);
      expect(isExactProductDetailUrl(p.product_url)).toBe(true);
      expect(typeof p.image_url).toBe('string');
      expect(sanitizeRetailerUrl(p.image_url!)).not.toBeNull();
      expect(p.image_url!.startsWith('https://')).toBe(true);
      officialPhotoCount++;

      // Strict 100% per-color photo parity: every clickable color circle MUST have a verified official photo
      const available = getAvailableColors(p);
      expect(available.length).toBeGreaterThanOrEqual(1);
      expect(p.color_images).toBeTruthy();
      for (const c of available) {
        const mapped = p.color_images?.[c];
        expect(typeof mapped).toBe('string');
        expect(mapped!.startsWith('https://')).toBe(true);
      }
      if (available.length > 1) {
        colorSwapCount++;
      }

      const studioImg = getStudioLookbookImage(p);
      expect(typeof studioImg).toBe('string');
      expect(studioImg.length).toBeGreaterThan(0);
      if (p.size_guide_url) {
        expect(sanitizeRetailerUrl(p.size_guide_url)).not.toBeNull();
      }
      if (getPublicSizingStatus(p, dataset.size_charts, dataset.measurements) === 'verified_official') {
        verifiedCount++;
      }
    }
    expect(activeBrands.size).toBe(42);
    expect(activeBrands.has('brand_hm')).toBe(true);
    expect(activeBrands.has('brand_zara')).toBe(true);
    expect(activeBrands.has('brand_adidas')).toBe(true);
    expect(activeBrands.has('brand_puma')).toBe(true);
    expect(activeBrands.has('brand_playdress')).toBe(true);
    expect(activeBrands.has('brand_graye')).toBe(true);
    expect(activeBrands.has('brand_bape')).toBe(true);
    expect(activeBrands.has('brand_champion')).toBe(true);
    expect(activeBrands.has('brand_motel_rocks')).toBe(true);
    expect(activeBrands.has('brand_lioness')).toBe(true);
    expect(activeBrands.has('brand_subdued')).toBe(true);
    expect(activeBrands.has('brand_white_fox')).toBe(true);
    expect(activeBrands.has('brand_brandy_melville')).toBe(true);
    expect(activeBrands.has('brand_skylar')).toBe(true);
    expect(activeBrands.has('brand_edikted')).toBe(true);
    expect(verifiedCount).toBe(1259);
    expect(officialPhotoCount).toBe(1259);
    expect(colorSwapCount).toBeGreaterThanOrEqual(330);
  });

  it('matches multi-word queries like "slim fit cotton on", "cotton on fitted tee", and "cheap shorts" against live products', () => {
    const dataset = createFounderSeedDataset();
    const brandById = new Map(dataset.brands.map((b) => [b.brand_id, b.name]));

    const cottonOnSlimMatches = dataset.products.filter((p) =>
      matchesCatalogQuery(p, brandById.get(p.brand_id) ?? '', 'slim fit cotton on')
    );
    expect(cottonOnSlimMatches.length).toBeGreaterThanOrEqual(3);

    const cottonOnSlimTeeMatches = dataset.products.filter((p) =>
      matchesCatalogQuery(p, brandById.get(p.brand_id) ?? '', 'cotton on slim tee')
    );
    expect(cottonOnSlimTeeMatches.length).toBeGreaterThanOrEqual(2);

    const cheapShortsMatches = dataset.products.filter((p) =>
      matchesCatalogQuery(p, brandById.get(p.brand_id) ?? '', 'cheap shorts')
    );
    expect(cheapShortsMatches.length).toBeGreaterThanOrEqual(5);
    expect(cheapShortsMatches.every((p) => p.category === 'Shorts' && (p.price ?? 999) <= 35)).toBe(true);

    const slimCutOnly = dataset.products.filter((p) => matchesFitCutFilter(p, 'slim'));
    expect(slimCutOnly.length).toBeGreaterThanOrEqual(25);

    // Smart natural-language description queries & closest-match fallback
    const entries = dataset.products.map((product) => ({
      product,
      brandName: brandById.get(product.brand_id) ?? '',
    }));

    const sleevelessWoman = searchCatalogProducts(entries, 'sleeveless woman top');
    expect(sleevelessWoman.items.length).toBeGreaterThanOrEqual(10);
    expect(sleevelessWoman.items.every((e) => (e.product.gender_context ?? '').toLowerCase() !== 'men')).toBe(true);

    // Typo tolerance + filler words
    const typoQuery = searchCatalogProducts(entries, 'looking for a cute sleevless girl tank');
    expect(typoQuery.items.length).toBeGreaterThanOrEqual(8);

    // Closest-match fallback never returns empty for complex descriptive requests
    const complexFallback = searchCatalogProducts(entries, 'neon velvet strapless woman jumpsuit');
    expect(complexFallback.items.length).toBeGreaterThan(0);
    expect(complexFallback.isClosestMatch).toBe(true);

    // Rich varieties of baggy jeans, crop tops, henleys, jorts, sweats, and SG/global sportswear brands
    expect(searchCatalogProducts(entries, 'baggy jeans').items.length).toBeGreaterThanOrEqual(30);
    expect(searchCatalogProducts(entries, 'crop top').items.length).toBeGreaterThanOrEqual(10);
    expect(searchCatalogProducts(entries, 'henley').items.length).toBeGreaterThanOrEqual(8);
    expect(searchCatalogProducts(entries, 'jorts').items.length).toBeGreaterThanOrEqual(15);
    expect(searchCatalogProducts(entries, 'baggy jean shorts').items.length).toBeGreaterThanOrEqual(5);
    expect(searchCatalogProducts(entries, 'sweats').items.length).toBeGreaterThanOrEqual(50);
    expect(searchCatalogProducts(entries, 'adidas').items.length).toBeGreaterThanOrEqual(15);
    expect(searchCatalogProducts(entries, 'puma').items.length).toBeGreaterThanOrEqual(25);
  });

  it('translates a single body profile into distinct accurate sizes across Love Bonito, Zara, COS, and Cotton On', () => {
    const dataset = createFounderSeedDataset();
    const profile = {
      profile_id: 'multi_brand_test',
      name: 'Maya',
      chest_cm: 88,
      waist_cm: 68,
      hips_cm: 95,
      inseam_cm: null,
      preference: 'regular' as const,
      updated_at: '2026-12-21T00:00:00Z',
      local_only_consent: true,
    };

    const lbChart = dataset.size_charts.find((c) => c.chart_id === 'chart_brand_lb_women')!;
    const coChart = dataset.size_charts.find((c) => c.chart_id === 'chart_brand_cottonon_women')!;
    const zaraChart = dataset.size_charts.find((c) => c.chart_id === 'chart_brand_zara_women')!;
    const cosChart = dataset.size_charts.find((c) => c.chart_id === 'chart_brand_cos_women')!;

    expect(evaluateBodyProfileCompatibility(lbChart, dataset.measurements, profile, 'Dresses').matchedSize).toBe('M');
    expect(evaluateBodyProfileCompatibility(coChart, dataset.measurements, profile, 'Dresses').matchedSize).toBe('XS (AU 8)');
    expect(evaluateBodyProfileCompatibility(zaraChart, dataset.measurements, profile, 'Dresses').matchedSize).toBe('S (EU 36)');
    expect(evaluateBodyProfileCompatibility(cosChart, dataset.measurements, profile, 'Tops').matchedSize).toBe('M (EU 38)');
  });

  it('maps every T-shirt, tank, skirt, jean, cardigan, parka, overshirt, resort shirt, satin dress, and chino to its matching studio silhouette', () => {
    const dataset = createFounderSeedDataset();
    const buttonUpKeys = new Set([
      'whitePoplinShirt',
      'stripedButtonUp',
      'redLinenShirt',
      'indigoDenimShirt',
      'mensLinenShirt',
      'shortSleeveResortShirt',
      'oxfordBlueShirt',
    ]);

    for (const p of dataset.products) {
      const key = getStudioAssetKey(p);
      const t = p.title.toLowerCase();
      if (p.category === 'Shorts') {
        expect(['khakiChinoShorts', 'athleticBlackShorts', 'denimShorts', 'cargoShorts']).toContain(key);
        if (t.includes('cargo')) expect(key).toBe('cargoShorts');
        continue;
      }
      if (t.includes('polo') && p.category === 'Tops') {
        expect(key).toBe('poloShirt');
        continue;
      }
      if (p.category === 'Tops' && (t.includes('t-shirt') || /\btee\b/.test(t))) {
        expect(buttonUpKeys.has(key)).toBe(false);
        expect([
          'whiteCrewTee',
          'blackCrewTee',
          'charcoalCrewTee',
          'navySlimTee',
          'fittedShortTee',
          'blackFittedLongSleeve',
        ]).toContain(key);
      }
      if (p.category === 'Tops' && t.includes('tank')) expect(key).toBe('ribbedTankTop');
      if (p.category === 'Skirts') {
        expect(['midiSkirt', 'pleatedMiniSkirt']).toContain(key);
      }
      if (p.category === 'Trousers' && t.includes('cargo')) {
        expect(key).toBe('cargoTrousers');
        continue;
      }
      if (p.category === 'Trousers' && (t.includes('jean') || t.includes('denim')) && !t.includes('jogger')) {
        expect(key).toBe('wideDenimJeans');
      }
      if (
        (p.category === 'Tops' || p.category === 'Outerwear') &&
        t.includes('hoodie') &&
        !t.includes('full-zip') &&
        !t.includes('full zip') &&
        !t.includes('zip-up') &&
        !t.includes('zip up') &&
        !t.includes('bomber') &&
        !t.includes('blouson')
      ) {
        expect(key).toBe('mensHoodie');
      }
      if (p.category === 'Outerwear' && (t.includes('bomber') || t.includes('blouson'))) {
        expect(key).toBe('bomberJacket');
      }
      if (p.category === 'Outerwear' && t.includes('cardigan') && !t.includes('trucker jacket')) {
        expect(key).toBe('knitCardigan');
      }
      if (t.includes('parka')) expect(key).toBe('lightParka');
      if (t.includes('overshirt')) expect(key).toBe('utilityOvershirt');
      if (t.includes('resort') || t.includes('camp collar') || t.includes('short sleeve shirt')) {
        expect(key).toBe('shortSleeveResortShirt');
      }
      if (p.category === 'Dresses' && (t.includes('satin') || t.includes('bias') || t.includes('silk'))) {
        expect(key).toBe('satinMidiDress');
      }
      if (p.category === 'Trousers' && t.includes('chino')) {
        expect(key).toBe('khakiChinoTrousers');
      }
      if (t.includes('trucker jacket')) {
        expect(key).toBe('denimTruckerJacket');
      }
      if (t.includes('define jacket') || t.includes('tech fleece windrunner')) {
        expect(key).toBe('athleticZipJacket');
      }
      if (p.category === 'Trousers' && (t.includes('jogger') || t.includes('align high-rise pant'))) {
        expect(key).toBe('athleticJoggers');
      }
      if (t.includes('massimo dutti') || (t.includes('wool') && t.includes('blazer'))) {
        expect(key).toBe('tailoredWoolBlazer');
      }
    }
  });

  it('provides valid photo-backed round colour swatches for all live items', () => {
    const dataset = createFounderSeedDataset();
    for (const p of dataset.products) {
      const colors = getAvailableColors(p);
      expect(colors.length).toBeGreaterThanOrEqual(1);
      for (const c of colors) {
        const swatch = resolveColorSwatch(c);
        expect(swatch.hex).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(swatch.label.length).toBeGreaterThan(0);
      }
    }
  });

  it('generates fabric-and-cut-aware garment fit guidance cleanly', () => {
    const oversizedRigid = getGarmentFitGuidance(
      { fit_label: 'Oversized boxy cut', fabric: '100% Cotton Poplin', category: 'Button-ups' },
      'fitted'
    );
    expect(oversizedRigid).toContain('size down');

    const stretchFitted = getGarmentFitGuidance(
      { fit_label: 'Second-skin fitted', fabric: '81% Nylon, 19% Lycra Elastane', category: 'Trousers' },
      'regular'
    );
    expect(stretchFitted).toContain('stretch');

    const rigidTrouser = getGarmentFitGuidance(
      { fit_label: 'Straight leg', fabric: '100% Cotton non-stretch denim', category: 'Trousers' },
      'regular'
    );
    expect(rigidTrouser).toContain('waist or hip');
  });
});

describe('APTUM AI Anthropometric Calibration & Brand Triangulation', () => {
  it('triangulates multiple brand anchors and try-on feedback into numerical consensus targets', () => {
    // Uniqlo Men M (official SG chart) = chest 100 / waist 80. If it felt too_tight -> +3 cm => chest 103 / waist 83.
    // Nike Men M [Tops] = chest 100 (upper-body only; does not contaminate waist).
    // Average chest = 101.5, waist = 83.0
    const summary = triangulateBrandAnchors(
      { brand: 'Uniqlo (Men)', size: 'M', fitFeel: 'too_tight' },
      undefined,
      [{ brand_name: 'Nike', category: 'Tops', size_label: 'M', outcome: 'perfect' }],
      'Men'
    );

    expect(summary.anchorCount).toBe(2);
    expect(summary.consensus.chest).toBe(101.5);
    expect(summary.consensus.waist).toBe(83);
  });

  it('applies Bayesian brand fusion, BMI guardrails, and honest heavy-outerwear uncertainty', () => {
    const anchors = triangulateBrandAnchors(
      { brand: 'Nike (Men)', size: 'M', fitFeel: 'perfect' },
      undefined,
      undefined,
      'Men'
    );

    // Raw vision drifted 12 cm high (112 vs Nike Men M chest 100)
    const fused = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        chest_cm: 112,
        waist_cm: 94,
        hips_cm: 102,
        inseam_cm: 80,
        clothing_bulk_class: 'fitted_everyday',
        uncertainty_cm: 2.0,
      },
      {
        imagesCount: 2,
        heightCm: 178,
        weightKg: 76,
        department: 'Men',
        preference: 'regular',
        anchors,
      }
    );

    // Raw vision drifted 12 cm high (112 vs Nike Men M chest 100); continuous BMI + brand anchor fusion pulls it close to true M (~102–104 cm)
    expect(fused.chest_cm).toBeLessThan(106);
    expect(fused.chest_cm).toBeGreaterThan(99);
    expect(fused.uncertainty_cm).toBeLessThanOrEqual(1.5);
    expect(fused.adaptations_applied.some((a) => a.includes('brand chest anchor'))).toBe(true);

    // Heavy outerwear with no brand/weight anchors must widen uncertainty and drop confidence to low
    const heavyCoat = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Women',
        chest_cm: 90,
        waist_cm: 72,
        hips_cm: 96,
        clothing_bulk_class: 'heavy_outerwear',
        confidence_level: 'high',
        uncertainty_cm: 1.5,
      },
      {
        imagesCount: 1,
        heightCm: 165,
        weightKg: null,
        department: 'Women',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(heavyCoat.confidence_level).toBe('low');
    expect(heavyCoat.uncertainty_cm).toBeGreaterThanOrEqual(3.6);
  });

  it('prevents Western-average overestimation on lean/slim frames via Ramanujan geometry, BMI volume physics, and W28 trouser anchoring', () => {
    // Verify Ramanujan ellipse perimeter on slim male torso widths
    const geoChest = ramanujanEllipsePerimeter(32.5, 0.66);
    expect(geoChest).toBeGreaterThan(84);
    expect(geoChest).toBeLessThan(87.5);

    // Verify lean male BMI prior (172 cm, 56 kg -> BMI 18.9) lands tightly in true lean range (~83 / 72 / 78 cm)
    const leanPrior = computeBmiVolumePrior(172, 56, 'Men', 'lean_slim');
    expect(leanPrior.chest).toBeGreaterThan(82);
    expect(leanPrior.chest).toBeLessThan(87);
    expect(leanPrior.waist).toBeGreaterThan(70);
    expect(leanPrior.waist).toBeLessThan(75);
    expect(leanPrior.hips).toBeGreaterThan(77);
    expect(leanPrior.hips).toBeLessThan(82);

    // Even if raw vision overestimated to 95 / 80.5 / 93.5, photogrammetric widths + weight + W28 pull it tightly into true lean range
    const calibrated = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'lean_slim',
        estimated_frontal_widths_cm: {
          chest_width_cm: 32.5,
          waist_width_cm: 27.6,
          hip_width_cm: 30.6,
        },
        depth_to_width_ratios: {
          chest_ratio: 0.66,
          waist_ratio: 0.66,
          hip_ratio: 0.67,
        },
        chest_cm: 95,
        waist_cm: 80.5,
        hips_cm: 93.5,
        clothing_bulk_class: 'regular_drape',
      },
      {
        imagesCount: 1,
        heightCm: 172,
        weightKg: 56,
        trouserWaistInches: 28,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(calibrated.chest_cm).toBeLessThan(88);
    expect(calibrated.waist_cm).toBeLessThan(74.5);
    expect(calibrated.hips_cm).toBeLessThan(83);
    expect(calibrated.adaptations_applied.some((a) => a.includes('Ramanujan'))).toBe(true);
    expect(calibrated.adaptations_applied.some((a) => a.includes('W28'))).toBe(true);
  });

  it('corrects residual arm-bleed chest (+4 cm) and pocket-flare hips (+6 cm) on lean male scans while preserving female hip curves', () => {
    // Reproduces residual v2 over-read (90 / 75 / 86) for a lean man whose true fit is ~86 / 73 / 80-81 cm
    const leanMale = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'balanced_average',
        chest_cm: 90,
        waist_cm: 75,
        hips_cm: 86,
        clothing_bulk_class: 'regular_drape',
      },
      {
        imagesCount: 1,
        heightCm: 172,
        weightKg: 58,
        trouserWaistInches: 28,
        department: 'Men',
        userBuild: 'lean_slim',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(leanMale.chest_cm).toBeGreaterThanOrEqual(84);
    expect(leanMale.chest_cm).toBeLessThanOrEqual(87.5);
    expect(leanMale.waist_cm).toBeGreaterThanOrEqual(71.5);
    expect(leanMale.waist_cm).toBeLessThanOrEqual(74.5);
    expect(leanMale.hips_cm).toBeGreaterThanOrEqual(78.5);
    expect(leanMale.hips_cm).toBeLessThanOrEqual(82.5);
    expect(
      leanMale.adaptations_applied.some(
        (a) => a.includes('Pocket-flare') || a.includes('BMI volume physics')
      )
    ).toBe(true);

    // Female natural hip curves must NOT be compressed by male pocket-flare stabilization
    const curvyWoman = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Women',
        frame_somatotype: 'curvy_full',
        chest_cm: 88,
        waist_cm: 68,
        hips_cm: 97,
        clothing_bulk_class: 'fitted_everyday',
      },
      {
        imagesCount: 1,
        heightCm: 164,
        weightKg: 58,
        department: 'Women',
        userBuild: 'curvy_full',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(curvyWoman.hips_cm).toBeGreaterThanOrEqual(93);
    expect(curvyWoman.adaptations_applied.some((a) => a.includes('Pocket-flare'))).toBe(false);
  });

  it('rejects impossible hallucinated depth ratios (> 1.05), trims loose clothing drape, and populates deterministic style_advice', () => {
    // Reproduces a real Flash Lite failure mode where depth_to_width_ratios exploded to [1.45, 1.25, 1.2]
    const corruptedRatios = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'balanced_average',
        clothing_bulk_class: 'regular_drape',
        estimated_frontal_widths_cm: {
          chest_width_cm: 33.5,
          waist_width_cm: 30.0,
          hip_width_cm: 33.0,
        },
        depth_to_width_ratios: {
          chest_ratio: 1.45,
          waist_ratio: 1.25,
          hip_ratio: 1.2,
        },
        chest_cm: 98.0,
        waist_cm: 81.0,
        hips_cm: 95.0,
      },
      {
        imagesCount: 1,
        heightCm: 175,
        weightKg: 67,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    // Must NOT slam 1.45 into maxDepth=0.86 and blow chest up to 100+ cm
    expect(corruptedRatios.chest_cm).toBeLessThan(96);
    expect(corruptedRatios.waist_cm).toBeLessThan(82);
    expect(corruptedRatios.hips_cm).toBeLessThan(93);

    // Valid ratios on regular_drape + loose_or_oversized apply Ramanujan geometry & clothing-drape trim
    const cleanLoose = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'balanced_average',
        clothing_bulk_class: 'loose_or_oversized',
        estimated_frontal_widths_cm: {
          chest_width_cm: 33.5,
          waist_width_cm: 30.5,
          hip_width_cm: 33.0,
        },
        depth_to_width_ratios: {
          chest_ratio: 0.71,
          waist_ratio: 0.7,
          hip_ratio: 0.71,
        },
        chest_cm: 98.0,
        waist_cm: 81.0,
        hips_cm: 95.0,
      },
      {
        imagesCount: 1,
        heightCm: 175,
        weightKg: 67,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(
      cleanLoose.adaptations_applied.some((a) =>
        a.includes('Ramanujan 3D ellipse geometry applied')
      )
    ).toBe(true);
    expect(cleanLoose.chest_cm).toBeGreaterThanOrEqual(89);
    expect(cleanLoose.chest_cm).toBeLessThanOrEqual(93.5);
    expect(cleanLoose.waist_cm).toBeGreaterThanOrEqual(77);
    expect(cleanLoose.waist_cm).toBeLessThanOrEqual(81.5);
    // Deterministic style_advice is always populated even when omitted from the vision response
    expect(cleanLoose.style_advice.best_top_cuts.length).toBeGreaterThan(0);
    expect(cleanLoose.style_advice.best_bottom_cuts.length).toBeGreaterThan(0);
  });

  it('isolates chest vs waist/hips by garmentType and adjusts for slim vs relaxed/oversized garment cuts', () => {
    const topRegular = triangulateBrandAnchors(
      {
        brand: 'Uniqlo (Men)',
        size: 'M',
        garmentType: 'top',
        garmentCut: 'regular',
        fitFeel: 'perfect',
      },
      undefined,
      undefined,
      'Men'
    );
    expect(topRegular.consensus.chest).toBe(100);
    expect(topRegular.consensus.waist).toBeNull();
    expect(topRegular.consensus.hips).toBeNull();
    expect(topRegular.hasLooseCutOnly).toBe(false);

    const topRelaxed = triangulateBrandAnchors(
      {
        brand: 'Uniqlo (Men)',
        size: 'S',
        garmentType: 'top',
        garmentCut: 'relaxed_oversized',
        fitFeel: 'perfect',
      },
      undefined,
      undefined,
      'Men'
    );
    // Uniqlo Men S midpoint is 92 cm; relaxed/oversized cut shifts +2 cm to 94 cm and flags softer fusion weight
    expect(topRelaxed.consensus.chest).toBe(94);
    expect(topRelaxed.consensus.waist).toBeNull();
    expect(topRelaxed.hasLooseCutOnly).toBe(true);

    const bottomSlim = triangulateBrandAnchors(
      {
        brand: "Levi's (Men)",
        size: 'S',
        garmentType: 'bottom',
        garmentCut: 'slim',
        fitFeel: 'perfect',
      },
      undefined,
      undefined,
      'Men'
    );
    // Bottom anchor must not pollute chest, and slim cut shifts waist/hips -2 cm
    expect(bottomSlim.consensus.chest).toBeNull();
    expect(bottomSlim.consensus.waist).toBe(75.5);
    expect(bottomSlim.consensus.hips).toBe(92.5);
  });

  it('maintains 0.0 cm drift between BRAND_CALIBRATION_SPECS and officialBrandCharts across all brands and resolves US/EU/AU/W size labels', () => {
    const { charts, measurements } = createOfficialBrandCharts();
    const chartMap: Record<string, string> = {
      'Uniqlo (Men)': 'chart_brand_uniqlo_men',
      'Uniqlo (Women)': 'chart_brand_uniqlo_women_tops',
      'Zara (Men)': 'chart_brand_zara_men',
      'Zara (Women)': 'chart_brand_zara_women',
      'H&M (Men)': 'chart_brand_hm_men',
      'H&M (Women)': 'chart_brand_hm_women',
      'Cotton On (Men)': 'chart_brand_cottonon_men',
      'Cotton On (Women)': 'chart_brand_cottonon_women',
      'Love, Bonito (Women)': 'chart_brand_lb_women',
      'MUJI (Men)': 'chart_brand_muji_men',
      'MUJI (Women)': 'chart_brand_muji_women',
      'COS (Men)': 'chart_brand_cos_men',
      'COS (Women)': 'chart_brand_cos_women',
      'Mango (Women)': 'chart_brand_mango_women',
      'Beyond The Vines (Unisex)': 'chart_brand_btv_women',
      'Our Second Nature (Women)': 'chart_brand_osn_women_body',
      'Nike (Men)': 'chart_brand_nike_men',
      'Nike (Women)': 'chart_brand_nike_women',
      'lululemon (Men)': 'chart_brand_lululemon_men',
      'lululemon (Women)': 'chart_brand_lululemon_women',
      "Levi's (Men)": 'chart_brand_levis_men',
      "Levi's (Women)": 'chart_brand_levis_women',
      'Massimo Dutti (Men)': 'chart_brand_md_men',
      'Massimo Dutti (Women)': 'chart_brand_md_women',
      'Giordano (Men)': 'chart_brand_giordano_men',
      'Giordano (Women)': 'chart_brand_giordano_women',
      'Decathlon (Men)': 'chart_brand_decathlon_men',
      'Decathlon (Women)': 'chart_brand_decathlon_women',
      'Pull&Bear (Men)': 'chart_brand_pullbear_men',
      'Pull&Bear (Women)': 'chart_brand_pullbear_women',
      'Adidas (Men)': 'chart_brand_adidas_men',
      'Adidas (Women)': 'chart_brand_adidas_women',
      'Benjamin Barker (Men)': 'chart_brand_benjamin_barker_men',
      "The Editor's Market (Women)": 'chart_brand_editors_market_women',
      'The Tinsel Rack (Women)': 'chart_brand_ttr_women',
      'In Good Company (Women)': 'chart_brand_igc_women',
      'In Good Company (Men)': 'chart_brand_igc_men',
      'Everlane (Women)': 'chart_brand_everlane_women',
      'Everlane (Men)': 'chart_brand_everlane_men',
      'Alo Yoga (Unisex)': 'chart_brand_alo_unisex',
      'Stüssy (Unisex)': 'chart_brand_stussy_unisex',
      'True Classic (Men)': 'chart_brand_true_classic_men',
      'Taylor Stitch (Men)': 'chart_brand_taylor_stitch_men',
      'YoungLA (Unisex)': 'chart_brand_youngla_unisex',
      'Fear of God (Unisex)': 'chart_brand_fog_unisex',
      'Princess Polly (Women)': 'chart_brand_princess_polly_women',
      'Oh Polly (Women)': 'chart_brand_oh_polly_women',
      'Represent (Men)': 'chart_brand_represent_men',
      'Reigning Champ (Men)': 'chart_brand_reigning_champ_men',
      'PANGAIA (Men)': 'chart_brand_pangaia_men',
      'PANGAIA (Women)': 'chart_brand_pangaia_women',
      'Marine Layer (Men)': 'chart_brand_marine_layer_men',
      'Marine Layer (Women)': 'chart_brand_marine_layer_women',
      'Outdoor Voices (Unisex)': 'chart_brand_outdoor_voices_unisex',
      'Aelfric Eden (Unisex)': 'chart_brand_aelfric_eden_unisex',
      'Puma (Men)': 'chart_brand_puma_men',
      'Puma (Women)': 'chart_brand_puma_women',
      'Playdress (Women)': 'chart_brand_playdress_women',
      'Graye Studio (Unisex)': 'chart_brand_graye_unisex',
      'BAPE (Unisex)': 'chart_brand_bape_unisex',
      'Champion (Men)': 'chart_brand_champion_men',
      'Champion (Women)': 'chart_brand_champion_women',
      'Motel Rocks (Women)': 'chart_brand_motel_rocks_women',
      'Lioness (Women)': 'chart_brand_lioness_women',
    };

    for (const [specBrand, chartId] of Object.entries(chartMap)) {
      const chart = charts.find((c) => c.chart_id === chartId);
      expect(chart).toBeTruthy();
      const chartMs = measurements.filter((m) => m.chart_id === chartId);
      const uniqueSizes = Array.from(new Set(chartMs.map((m) => m.size_label)));

      for (const officialSize of uniqueSizes) {
        const summary = triangulateBrandAnchors(
          { brand: specBrand, size: officialSize, fitFeel: 'perfect' },
          undefined,
          undefined
        );
        const chestM = chartMs.find(
          (m) => m.size_label === officialSize && m.measurement_name === 'body_chest'
        );
        const waistM = chartMs.find(
          (m) => m.size_label === officialSize && m.measurement_name === 'body_waist'
        );
        const hipsM = chartMs.find(
          (m) => m.size_label === officialSize && m.measurement_name === 'body_hips'
        );
        if (chestM) expect(summary.consensus.chest).toBe(chestM.normalized_cm);
        if (waistM) expect(summary.consensus.waist).toBe(waistM.normalized_cm);
        if (hipsM) expect(summary.consensus.hips).toBe(hipsM.normalized_cm);
      }
    }

    // Explicitly verify lululemon US 6 (S/M) & H&M S/M (EU 38) feedback resolution
    const luluUs6 = triangulateBrandAnchors(
      undefined,
      undefined,
      [{ brand_name: 'lululemon', category: 'Tops', size_label: 'US 6 (S/M)', outcome: 'perfect' }],
      'Women'
    );
    expect(luluUs6.consensus.chest).toBe(86);

    // Verify Men's chart uses "Chest" (never "Bust") and avoids painfully tight recommendations
    const uniqloMenChart = charts.find((c) => c.chart_id === 'chart_brand_uniqlo_men')!;
    const menOutcome = compareBodyProfileToChart(
      uniqloMenChart,
      measurements,
      {
        profile_id: 'men_test',
        name: 'Men Test',
        department: 'Men',
        chest_cm: 86,
        waist_cm: 73,
        hips_cm: 81,
        inseam_cm: 77,
        preference: 'regular',
        updated_at: '2026-12-21T00:00:00Z',
        local_only_consent: true,
      },
      'Tops'
    );
    expect(menOutcome.status).toBe('matched');
    expect(menOutcome.fit_summary).toContain('Chest');
    expect(menOutcome.fit_summary).not.toContain('Bust');
    if (menOutcome.between_sizes_note) {
      expect(menOutcome.between_sizes_note).toContain('Chest');
      expect(menOutcome.between_sizes_note).not.toContain('Bust');
    }

    // Tightness asymmetry check: on Mango Women (S=86, M=92), a regular-fit 89 cm bust sits 3 cm above S (too tight) vs 3 cm below M -> recommends M
    const mangoChart = charts.find((c) => c.chart_id === 'chart_brand_mango_women')!;
    const betweenSizeOutcome = compareBodyProfileToChart(
      mangoChart,
      measurements,
      {
        profile_id: 'asym_test',
        name: 'Asym Test',
        department: 'Women',
        chest_cm: 89,
        waist_cm: 69,
        hips_cm: 97,
        inseam_cm: null,
        preference: 'regular',
        updated_at: '2026-12-21T00:00:00Z',
        local_only_consent: true,
      },
      'Tops'
    );
    expect(betweenSizeOutcome.status).toBe('matched');
    expect(betweenSizeOutcome.recommended_size).toBe('M (EU 38)');
  });
});

describe('FitNote 3.0 CSV / JSON Importer', () => {
  it('validates synthetic CSV sample, blocks unsafe URLs, deduplicates variants, and stages as drafts', () => {
    const dataset = createFounderSeedDataset();
    const existingIds = new Set(dataset.products.map((p) => p.external_product_id));
    const report = parseAndValidateImport('sample.csv', SYNTHETIC_DEMO_CSV_SAMPLE, existingIds);

    expect(report.totalRows).toBe(4);
    expect(report.validRows).toBe(3);
    expect(report.errorRows).toBe(1);

    const osnRow = report.stagedRows.find((r) => r.externalProductId === 'OSN-DEMO-904')!;
    expect(osnRow.sizes).toEqual(['XS', 'S', 'M', 'L']);
    expect(osnRow.warnings.some((w) => w.includes('Duplicate size variant'))).toBe(true);

    const { nextDataset, importedCount } = commitStagedImportToDataset(dataset, report, 'QA Bot', true);
    expect(importedCount).toBe(3);
    expect(nextDataset.products.length).toBe(dataset.products.length + 3);
    expect(nextDataset.products[0].status).toBe('draft');
  });

  it('parses founder market-catalog.json (null price + source_url) and verified-size-data.json records natively', () => {
    const marketJson = JSON.stringify({
      observed_on: '2026-11-06',
      products: [
        {
          id: 'uq-482788',
          brand: 'Uniqlo',
          product_id: '482788',
          name: 'Linen Blend Tiered Dress',
          category: 'Dresses',
          cut: 'Fit-and-flare with a full skirt',
          fabric: 'Body: 66% cotton, 34% linen.',
          source_url: 'https://www.uniqlo.com/sg/en/products/E482788-000/00',
          price: null,
          colors: ['red', 'black'],
          observed_on: '2026-11-06',
        },
      ],
    });

    const marketReport = parseAndValidateImport('market-catalog.json', marketJson, new Set());
    expect(marketReport.validRows).toBe(1);
    expect(marketReport.stagedRows[0].price).toBeNull();
    expect(marketReport.stagedRows[0].colors).toEqual(['red', 'black']);

    const verifiedJson = JSON.stringify({
      schema_version: 1,
      records: [
        {
          id: 'uniqlo-489227-000-01',
          brand: 'Uniqlo',
          name: "Women's Rayon Blouse",
          product_code: 'E489227-000/01',
          url: 'https://www.uniqlo.com/sg/en/products/E489227-000/01',
          observed_on: '2026-12-20',
          measurement_type: 'finished_garment',
          sizes: [
            { size: 'XS', flat_chest_width_cm: 48.0, body_length_cm: 62.5 },
            { size: 'M', flat_chest_width_cm: 52.0, body_length_cm: 66.5 },
          ],
        },
      ],
    });

    const verifiedReport = parseAndValidateImport('verified-size-data.json', verifiedJson, new Set());
    expect(verifiedReport.validRows).toBe(1);
    expect(verifiedReport.stagedRows[0].stagedChart?.measurementType).toBe('flat_lay');
    expect(verifiedReport.stagedRows[0].stagedChart?.entries.length).toBe(4);
  });

  it('validates imported image_url fields and ignores unsafe image schemes', () => {
    const json = JSON.stringify([
      {
        brand: 'Uniqlo',
        name: 'Valid Photo Item',
        source_url: 'https://www.uniqlo.com/sg/en/products/E489227-000/01',
        image_url: 'https://cdn.example.com/item.jpg',
        price: 39.9,
      },
      {
        brand: 'Zara',
        name: 'Unsafe Photo Item',
        source_url: 'https://www.zara.com/sg/',
        image_url: 'javascript:alert(1)',
        price: 59.9,
      },
    ]);
    const report = parseAndValidateImport('photos.json', json, new Set());
    expect(report.validRows).toBe(2);
    expect(report.stagedRows[0].imageUrl).toBe('https://cdn.example.com/item.jpg');
    expect(report.stagedRows[1].imageUrl).toBeUndefined();
    expect(report.stagedRows[1].warnings.some((w) => w.includes('image_url'))).toBe(true);
  });

  it('uses direct front+side 3D Ramanujan axes with snug tape compression and wide-angle lens correction', () => {
    const rawAxes = ramanujanEllipseFromAxes(32.0, 21.0, 1.0);
    const snugAxes = ramanujanEllipseFromAxes(32.0, 21.0, 0.985);
    expect(rawAxes).toBeGreaterThan(83);
    expect(rawAxes).toBeLessThan(86);
    expect(snugAxes).toBeLessThan(rawAxes);

    const standardScan = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'balanced_average',
        camera_distance_class: 'standard_standing',
        estimated_frontal_widths_cm: {
          chest_width_cm: 34.5,
          waist_width_cm: 29.5,
          hip_width_cm: 33.5,
        },
        estimated_side_depths_cm: {
          chest_depth_cm: 23.0,
          waist_depth_cm: 20.0,
          hip_depth_cm: 23.0,
        },
        chest_cm: 94,
        waist_cm: 80,
        hips_cm: 92,
        clothing_bulk_class: 'fitted_everyday',
      },
      {
        imagesCount: 2,
        heightCm: 175,
        weightKg: 68,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    const wideAngleScan = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'balanced_average',
        camera_distance_class: 'close_wide_angle',
        estimated_frontal_widths_cm: {
          chest_width_cm: 34.5,
          waist_width_cm: 29.5,
          hip_width_cm: 33.5,
        },
        estimated_side_depths_cm: {
          chest_depth_cm: 23.0,
          waist_depth_cm: 20.0,
          hip_depth_cm: 23.0,
        },
        chest_cm: 94,
        waist_cm: 80,
        hips_cm: 92,
        clothing_bulk_class: 'fitted_everyday',
      },
      {
        imagesCount: 2,
        heightCm: 175,
        weightKg: 68,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(
      standardScan.adaptations_applied.some((a) => a.includes('Direct front+side Ramanujan'))
    ).toBe(true);
    expect(
      wideAngleScan.adaptations_applied.some((a) => a.includes('Wide-angle lens perspective'))
    ).toBe(true);
    expect(wideAngleScan.chest_cm).toBeLessThan(standardScan.chest_cm);
    expect(wideAngleScan.waist_cm).toBeLessThan(standardScan.waist_cm);
  });

  it('applies tighter trouser-waist anchor ease for Women than Men and true ankle-bone inseam defaults', () => {
    const womanW26 = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Women',
        chest_cm: 83,
        waist_cm: 68,
        hips_cm: 91,
        clothing_bulk_class: 'fitted_everyday',
      },
      {
        imagesCount: 1,
        heightCm: 162,
        weightKg: 52,
        trouserWaistInches: 26,
        department: 'Women',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    // 26 * 2.54 + 0.5 = 66.54 cm (true tape waist without male vanity inflation)
    expect(womanW26.waist_cm).toBeGreaterThanOrEqual(65.5);
    expect(womanW26.waist_cm).toBeLessThanOrEqual(67.2);
    // 162 * 0.44 = 71.3 cm true ankle-bone inseam
    expect(womanW26.inseam_cm).toBeCloseTo(71.3, 1);
  });

  it('renders the full APTUM React application via SSR with zero console errors or warnings', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = renderToString(React.createElement(App));
      expect(html).toContain('APTUM');
      expect(html).toContain('AI Fit Scan');
      expect(html).toContain('How it works');
      expect(html).not.toContain('Admin Studio');
      expect(html).not.toContain('>Studio<');
      expect(html).not.toContain('<table');
      expect(html).not.toContain('Cross-Brand Preview');
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it('caches, coalesces concurrent traffic spikes, and debounces fit scan API requests', async () => {
    let clock = 10_000;
    const layer = new FitScanStabilityLayer<{ chest_cm: number }>({
      maxEntries: 2,
      ttlMs: 60_000,
      debounceMs: 1_000,
      rateWindowMs: 60_000,
      maxRequestsPerWindow: 5,
      nowFn: () => clock,
    });

    let upstreamCalls = 0;
    let releaseFirst!: () => void;
    const slowProducer = () =>
      new Promise<{ chest_cm: number }>((resolve) => {
        upstreamCalls += 1;
        releaseFirst = () => resolve({ chest_cm: 96 });
      });

    // Spike of 3 identical concurrent requests -> coalesced into 1 upstream call
    const p1 = layer.execute('digest_a', 'ip_1', slowProducer);
    const p2 = layer.execute('digest_a', 'ip_2', slowProducer);
    const p3 = layer.execute('digest_a', 'ip_3', slowProducer);
    releaseFirst();

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(upstreamCalls).toBe(1);
    expect(r1.ok && r1.source).toBe('fresh');
    expect(r2.ok && r2.source).toBe('coalesced');
    expect(r3.ok && r3.source).toBe('coalesced');

    // Immediate replay hits LRU cache with 0 upstream calls
    const cached = await layer.execute('digest_a', 'ip_1', async () => {
      upstreamCalls += 1;
      return { chest_cm: 999 };
    });
    expect(cached.ok && cached.source).toBe('cache');
    expect(upstreamCalls).toBe(1);

    // Rapid distinct request from same client inside debounce window is debounced
    clock += 300;
    const debounced = await layer.execute('digest_b', 'ip_1', async () => ({ chest_cm: 90 }));
    expect(debounced.ok).toBe(false);
    if (!debounced.ok) {
      expect(debounced.status).toBe(429);
      expect(debounced.reason).toBe('debounced');
    }

    // After debounce window elapses, distinct request succeeds
    clock += 1_000;
    const allowed = await layer.execute('digest_b', 'ip_1', async () => {
      upstreamCalls += 1;
      return { chest_cm: 90 };
    });
    expect(allowed.ok && allowed.source).toBe('fresh');
    expect(upstreamCalls).toBe(2);
  });

  it('normalizes brand-specific size charts into a single canonical user FitProfile and validates checkout sizes', () => {
    const dataset = createFounderSeedDataset();
    const menBrands = getNormalizableBrandCharts(
      dataset.brands,
      dataset.size_charts,
      dataset.measurements,
      'Men'
    );
    expect(menBrands.length).toBeGreaterThanOrEqual(15);

    const uniqlo = menBrands.find((b) => b.brandId === 'brand_uniqlo')!;
    const zara = menBrands.find((b) => b.brandId === 'brand_zara')!;
    expect(uniqlo).toBeTruthy();
    expect(zara).toBeTruthy();

    const uniqloChart = dataset.size_charts.find((c) => c.chart_id === uniqlo.chartId)!;
    const rows = normalizeBrandChartRows(uniqloChart, dataset.measurements);
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows[0].chestCm).toBeGreaterThan(70);

    const normalized = translateBrandSizesToNormalizedProfile(
      [
        {
          brandId: uniqlo.brandId,
          brandName: uniqlo.brandName,
          chartId: uniqlo.chartId,
          sizeLabel: 'M',
          fitFeel: 'perfect',
        },
        {
          brandId: zara.brandId,
          brandName: zara.brandName,
          chartId: zara.chartId,
          sizeLabel: 'M',
          fitFeel: 'perfect',
        },
      ],
      dataset.size_charts,
      dataset.measurements,
      {
        name: 'Alex',
        department: 'Men',
        preference: 'regular',
      }
    );

    expect(normalized).not.toBeNull();
    expect(normalized!.translatedBrandsCount).toBe(2);
    expect(normalized!.confidence).toBe('high');
    expect(normalized!.profile.chest_cm).toBeGreaterThanOrEqual(88);
    expect(normalized!.profile.chest_cm).toBeLessThanOrEqual(102);

    // Direct checkout validation against the normalized saved profile
    const menTop = dataset.products.find(
      (p) => p.brand_id === 'brand_uniqlo' && p.gender_context === 'Men' && p.category === 'Tops'
    )!;
    const lockedMatch = validateCheckoutSizeAgainstProfile(
      menTop,
      'M',
      dataset.size_charts,
      dataset.measurements,
      normalized!.profile
    );
    expect(lockedMatch.canProceedDirectly).toBe(true);
    expect(['locked_match', 'between_sizes']).toContain(lockedMatch.state);

    const tightMismatch = validateCheckoutSizeAgainstProfile(
      menTop,
      'XS',
      dataset.size_charts,
      dataset.measurements,
      normalized!.profile
    );
    expect(tightMismatch.state).toBe('mismatch_tight');
    expect(tightMismatch.canProceedDirectly).toBe(false);
    expect(tightMismatch.recommendedSize).toBe('M');

    const noProfile = validateCheckoutSizeAgainstProfile(
      menTop,
      'M',
      dataset.size_charts,
      dataset.measurements,
      null
    );
    expect(noProfile.state).toBe('no_profile');
    expect(noProfile.canProceedDirectly).toBe(false);
  });

  it('calibrates measurements cleanly using AI-estimated height when no user height anchor is provided', () => {
    const calibrated = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Women',
        estimated_height_cm: 164,
        chest_cm: 85,
        waist_cm: 67,
        hips_cm: 92,
        clothing_bulk_class: 'fitted_everyday',
      },
      {
        imagesCount: 1,
        heightCm: null,
        weightKg: 54,
        department: 'Women',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(calibrated.estimated_height_cm).toBe(164);
    expect(calibrated.inseam_cm).toBeCloseTo(164 * 0.44, 0);
    expect(calibrated.calibration_notes).toContain('164 cm');
    expect(calibrated.style_advice.best_top_cuts.length).toBeGreaterThanOrEqual(2);
    expect(calibrated.style_advice.best_bottom_cuts.length).toBeGreaterThanOrEqual(2);
    expect(calibrated.style_advice.top_advice.length).toBeGreaterThan(10);
    expect(calibrated.style_advice.bottom_advice.length).toBeGreaterThan(10);
  });

  it('produces tailored top and bottom style recommendations from body frame analysis', () => {
    const aiProvided = calibrateVisionEstimate(
      {
        photo_usable: true,
        detected_department: 'Men',
        frame_somatotype: 'athletic_taper',
        chest_cm: 98,
        waist_cm: 78,
        hips_cm: 94,
        style_advice: {
          best_top_cuts: ['Slim Fit', 'Regular Fit'],
          top_advice: 'Tailored shoulders highlight an athletic V-taper cleanly.',
          best_bottom_cuts: ['Athletic Tapered', 'Straight Leg'],
          bottom_advice: 'Tapered trousers give thigh room without looking baggy at the ankle.',
        },
      },
      {
        imagesCount: 1,
        heightCm: 178,
        weightKg: 74,
        department: 'Men',
        preference: 'regular',
        anchors: triangulateBrandAnchors(),
      }
    );

    expect(aiProvided.style_advice.best_top_cuts).toEqual(['Slim Fit', 'Regular Fit']);
    expect(aiProvided.style_advice.best_bottom_cuts).toEqual(['Athletic Tapered', 'Straight Leg']);

    const leanFallback = buildFrameStyleAdvice('lean_slim', 'Men', 173);
    expect(leanFallback.best_top_cuts.length).toBeGreaterThanOrEqual(2);
    expect(leanFallback.best_bottom_cuts.length).toBeGreaterThanOrEqual(2);

    const curvyFallback = buildFrameStyleAdvice('curvy_full', 'Women', 162);
    expect(curvyFallback.best_top_cuts.length).toBeGreaterThanOrEqual(2);
    expect(curvyFallback.best_bottom_cuts.length).toBeGreaterThanOrEqual(2);
  });

  it('groups the full catalog into Tops, Bottoms, Jackets, and Dresses and orders by frame suitability then A–Z', () => {
    const dataset = createFounderSeedDataset();
    const groups = new Set(dataset.products.map((p) => getCatalogGroupForCategory(p.category)));
    expect(CATALOG_GROUP_ORDER).toEqual(['Tops', 'Bottoms', 'Jackets', 'Dresses']);
    expect([...groups].sort()).toEqual(['Bottoms', 'Dresses', 'Jackets', 'Tops']);

    const womenLeanProfile = {
      profile_id: 'w_lean',
      name: 'Maya',
      department: 'Women' as const,
      chest_cm: 82,
      waist_cm: 64,
      hips_cm: 89,
      inseam_cm: 74,
      preference: 'fitted' as const,
      frame_somatotype: 'lean_slim' as const,
      detected_build: 'Lean slim frame',
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    };

    const menAthleticProfile = {
      profile_id: 'm_ath',
      name: 'Marcus',
      department: 'Men' as const,
      chest_cm: 98,
      waist_cm: 78,
      hips_cm: 94,
      inseam_cm: 80,
      preference: 'fitted' as const,
      frame_somatotype: 'athletic_taper' as const,
      detected_build: 'Athletic frame',
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    };

    const sampleTops = [
      {
        ...dataset.products[0],
        product_id: 't_oversized',
        title: 'Alpha Oversized Hoodie',
        category: 'Tops',
        fit_label: 'Oversized baggy fit',
        description: 'Relaxed oversized hoodie.',
      },
      {
        ...dataset.products[0],
        product_id: 't_tank_z',
        title: 'Zeta Ribbed Tank Top',
        category: 'Tops',
        fit_label: 'Fitted cut',
        description: 'Sleeveless ribbed tank.',
      },
      {
        ...dataset.products[0],
        product_id: 't_tank_a',
        title: 'Airy Sleeveless Tank Top',
        category: 'Tops',
        fit_label: 'Fitted cut',
        description: 'Lightweight sleeveless tank.',
      },
      {
        ...dataset.products[0],
        product_id: 't_slim_tee_b',
        title: 'Classic Slim Fit Tee',
        category: 'Tops',
        fit_label: 'Slim fit',
        description: 'Tailored slim fit crew tee.',
      },
      {
        ...dataset.products[0],
        product_id: 't_slim_tee_a',
        title: 'Apex Slim Fit Tee',
        category: 'Tops',
        fit_label: 'Slim fit',
        description: 'Clean slim fit tee.',
      },
    ];

    const womenRanked = sortByStyleThenAlphabetical(
      sampleTops.map((product) => ({
        product,
        brandName: 'Test',
        styleScore: scoreProductForProfile(product, womenLeanProfile),
      }))
    );
    expect(womenRanked[0].product.title).toBe('Airy Sleeveless Tank Top');
    expect(womenRanked[1].product.title).toBe('Zeta Ribbed Tank Top');
    expect(womenRanked[womenRanked.length - 1].product.title).toBe('Alpha Oversized Hoodie');

    const menRanked = sortByStyleThenAlphabetical(
      sampleTops.map((product) => ({
        product,
        brandName: 'Test',
        styleScore: scoreProductForProfile(product, menAthleticProfile),
      }))
    );
    expect(menRanked[0].product.title).toBe('Apex Slim Fit Tee');
    expect(menRanked[1].product.title).toBe('Classic Slim Fit Tee');
    expect(menRanked[menRanked.length - 1].product.title).toBe('Alpha Oversized Hoodie');

    // Without a profile, alphabetical A–Z puts Alpha first
    const alphaOnly = sampleTops
      .map((product) => ({ product, brandName: 'Test' }))
      .sort(compareByAlphabetical);
    expect(alphaOnly[0].product.title).toBe('Airy Sleeveless Tank Top');
    expect(alphaOnly[1].product.title).toBe('Alpha Oversized Hoodie');

    expect(getCategoryStyleGuidance('Tops', womenLeanProfile).recommendedTypes[0]).toContain('Tank');
    expect(getCategoryStyleGuidance('Tops', menAthleticProfile).recommendedTypes[0]).toContain('Slim');
    expect(getCategoryStyleGuidance('Jackets', womenLeanProfile).recommendedTypes.length).toBeGreaterThanOrEqual(2);
    expect(getCategoryStyleGuidance('Dresses', womenLeanProfile).recommendedTypes.length).toBeGreaterThanOrEqual(2);

    // Popular brands rank ahead of niche labels within the same fit tier, then A–Z
    const popVsNiche = [
      { product: { ...sampleTops[2], title: 'Aardvark Ribbed Tank Top' }, brandName: 'Skylar' },
      { product: { ...sampleTops[2], title: 'Zebra Ribbed Tank Top' }, brandName: 'Uniqlo' },
      { product: { ...sampleTops[2], title: 'Basic Ribbed Tank Top' }, brandName: 'Cotton On' },
    ];
    const popRanked = sortByStyleThenAlphabetical(
      popVsNiche.map((entry) => ({
        ...entry,
        styleScore: scoreProductForProfile(entry.product, womenLeanProfile),
      }))
    );
    expect(popRanked.map((x) => x.brandName)).toEqual(['Cotton On', 'Uniqlo', 'Skylar']);

    // Every multi-color swatch returned by getAvailableColors must map to a distinct image URL
    for (const p of dataset.products) {
      const cols = getAvailableColors(p);
      if (cols.length < 2 || !p.color_images) continue;
      const urls = cols.map((c) => p.color_images?.[c]?.trim() ?? '');
      expect(new Set(urls).size).toBe(cols.length);
    }
  });
});

describe('Data-Calibrated Cross-Brand Fit Engine & Feedback Loop', () => {
  it('validates anthropometric proportions against 14-cm bounds and estimates 3D zones', () => {
    expect(Object.keys(ANTHROPOMETRY_BOUNDS_BY_DEPT.Men)).toHaveLength(14);
    expect(STARTER_MODCLOTH_RTR_PRIORS.length).toBeGreaterThanOrEqual(10);
    expect(STARTER_BRAND_OFFSET_WEIGHTS.map((b) => b.brandKey)).toEqual(
      expect.arrayContaining(['uniqlo', 'zara', 'h&m', 'cotton on'])
    );

    const realistic = validateAnthropometricProportions({
      profile_id: 'p_real',
      name: 'Realistic',
      department: 'Men',
      height_cm: 176,
      chest_cm: 96,
      waist_cm: 80,
      hips_cm: 96,
      inseam_cm: 79,
      preference: 'regular',
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    });
    expect(realistic.isPlausible).toBe(true);
    expect(realistic.sanityScore).toBeGreaterThanOrEqual(90);
    expect(realistic.estimated3d.biacromial_breadth_cm).toBeGreaterThan(40);
    expect(realistic.estimated3d.reported_pants_waist_in).toBe(31);

    const outlier = validateAnthropometricProportions({
      profile_id: 'p_out',
      name: 'Outlier',
      department: 'Women',
      height_cm: 165,
      chest_cm: 62, // below adult bound
      waist_cm: 112, // impossible waist-to-chest ratio
      hips_cm: 92,
      inseam_cm: 50,
      preference: 'regular',
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    });
    expect(outlier.isPlausible).toBe(false);
    expect(outlier.warnings.length).toBeGreaterThanOrEqual(2);
    expect(outlier.sanityScore).toBeLessThan(65);
  });

  it('classifies fabric ease windows and flags tight fit sooner on woven non-stretch than stretch knit', () => {
    expect(classifyFabricStretch('100% Cotton Oxford Poplin', 'Button-ups', 'Classic Oxford Shirt')).toBe(
      'woven_non_stretch'
    );
    expect(classifyFabricStretch('100% Cotton non-stretch denim', 'Trousers', '501 Original Jeans')).toBe(
      'denim_rigid'
    );
    expect(classifyFabricStretch('95% Cotton, 5% Elastane', 'Tops', 'Ribbed Crew Tee')).toBe(
      'knit_jersey'
    );
    expect(classifyFabricStretch('80% Nylon, 20% Lycra Elastane', 'Trousers', 'Align Legging')).toBe(
      'athletic_stretch'
    );

    expect(FABRIC_EASE_WINDOWS.woven_non_stretch.minChestEaseCm).toBeGreaterThan(
      FABRIC_EASE_WINDOWS.knit_jersey.minChestEaseCm
    );
    expect(FABRIC_EASE_WINDOWS.woven_non_stretch.toleranceStrictness).toBeGreaterThan(
      FABRIC_EASE_WINDOWS.athletic_stretch.toleranceStrictness
    );
    expect(normalizeFitPreference('slim')).toBe('fitted');

    const dataset = createFounderSeedDataset();
    const chart = dataset.size_charts.find((c) => c.chart_id === 'chart_brand_uniqlo_men')!;
    const profile = {
      profile_id: 'ease_test',
      name: 'Ease Test',
      department: 'Men' as const,
      height_cm: 177,
      chest_cm: 99,
      waist_cm: 83,
      hips_cm: 96,
      inseam_cm: 80,
      preference: 'regular' as const,
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    };
    const bodyOutcome = compareBodyProfileToChart(chart, dataset.measurements, profile, 'Tops');
    const baseProd = dataset.products[0];

    const wovenTight = evaluateGarmentFit(
      { ...baseProd, title: 'Oxford Button-Up Shirt', category: 'Button-ups', fabric: '100% Cotton Oxford' },
      'Uniqlo',
      bodyOutcome,
      profile,
      undefined,
      'S'
    )!;
    const stretchEval = evaluateGarmentFit(
      { ...baseProd, title: 'Compression Base Tee', category: 'Tops', fabric: '82% Polyester, 18% Elastane' },
      'Uniqlo',
      bodyOutcome,
      profile,
      undefined,
      'S'
    )!;

    expect(wovenTight.fitVerdict).toBe('tight');
    expect(wovenTight.fitAlertHeadline).toContain('Small / Tight');
    expect(wovenTight.zoneSummary).toContain('ease');
    expect(wovenTight.confidenceScore).toBeGreaterThanOrEqual(38);
    expect(wovenTight.confidenceScore).toBeLessThanOrEqual(99);
    // Athletic stretch tolerates tighter size S better than rigid woven
    expect(stretchEval.confidenceScore).toBeGreaterThan(wovenTight.confidenceScore);

    // Oversized preference recommends larger or equal size compared to fitted preference
    const fittedEval = evaluateGarmentFit(
      { ...baseProd, title: 'Classic Crew Tee', category: 'Tops', fabric: '100% Cotton Jersey' },
      'Uniqlo',
      bodyOutcome,
      { ...profile, preference: 'fitted' }
    )!;
    const oversizedEval = evaluateGarmentFit(
      { ...baseProd, title: 'Classic Crew Tee', category: 'Tops', fabric: '100% Cotton Jersey' },
      'Uniqlo',
      bodyOutcome,
      { ...profile, preference: 'oversized' }
    )!;
    const order = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'];
    expect(order.indexOf(oversizedEval.recommendedSize!)).toBeGreaterThanOrEqual(
      order.indexOf(fittedEval.recommendedSize!)
    );
  });

  it('normalizes SEA/AU core brands and calibrates offsets from anonymized feedback ledger', () => {
    const profile = {
      profile_id: 'cross_test',
      name: 'SG Tester',
      department: 'Men' as const,
      height_cm: 176,
      chest_cm: 96,
      waist_cm: 80,
      hips_cm: 95,
      inseam_cm: 79,
      preference: 'regular' as const,
      updated_at: '2026-12-24T00:00:00Z',
      local_only_consent: true,
    };

    const eq = getCrossBrandSizeEquivalents(profile, 'Uniqlo', 'M', 'Tops')!;
    expect(eq.summary).toContain('Uniqlo M ≈ Zara');
    expect(eq.summary).toContain('+3 cm chest');
    expect(eq.equivalents.map((e) => e.brand)).toEqual(['Uniqlo', 'Zara', 'H&M', 'Cotton On']);
    expect(eq.equivalents.find((e) => e.brand === 'Zara')?.size).toBe('L');

    // Simulate 5 "Fits Small" outcomes on Zara Tops -> offset shifts more negative safely
    const baseZara = getBrandOffset('Zara', 'Tops', 'Men');
    const calibrated = applyFeedbackCalibration(
      Array.from({ length: 5 }, (_, i) => ({
        entry_id: `e_${i}`,
        measurement_lock: { chest_cm: 96, waist_cm: 80, hips_cm: 95, inseam_cm: 79, height_cm: 176 },
        brand: 'Zara',
        sku_id: `zara_${i}`,
        category: 'Tops',
        size_selected: 'M',
        fit_outcome: 'fits_small' as const,
        recorded_at: '2026-12-24T00:00:00Z',
      }))
    );
    const updatedZara = getBrandOffset('Zara', 'Tops', 'Men', calibrated);
    expect(updatedZara.chestOffsetCm).toBeLessThan(baseZara.chestOffsetCm);
    expect(updatedZara.sampleCount).toBe(5);
    expect(updatedZara.chestOffsetCm).toBeGreaterThanOrEqual(-8.5); // bounded against runaway drift

    // Verify anonymized localStorage ledger persistence
    const store = new Map<string, string>();
    const prevLS = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      } as Storage,
    });
    try {
      clearFitFeedbackLedger();
      expect(loadFitFeedbackLedger()).toEqual([]);
      appendFitFeedbackLedgerEntry({
        measurement_lock: { chest_cm: 96, waist_cm: 80, hips_cm: 95, inseam_cm: 79, height_cm: 176 },
        brand: 'Cotton On',
        sku_id: 'co-123',
        category: 'Tops',
        size_selected: 'M',
        fit_outcome: 'perfect_fit',
      });
      const loaded = loadFitFeedbackLedger();
      expect(loaded).toHaveLength(1);
      expect(loaded[0].brand).toBe('Cotton On');
      expect(loaded[0].fit_outcome).toBe('perfect_fit');
      expect('name' in loaded[0]).toBe(false);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevLS,
      });
    }
  });

  it('enforces ISO 8559 tailoring ease ranges, stretch >= 20% negative-ease gate, layering, and seated/shrinkage warnings', () => {
    // 1. Woven tops never allow negative ease even if stretchPct is mistakenly high
    const wovenFitted = resolveTargetEaseRanges({
      category: 'Button-ups',
      fabricClass: 'woven_non_stretch',
      stretchPct: 0,
      fitPref: 'slim',
    });
    expect(wovenFitted.chest.min).toBeGreaterThanOrEqual(5.0);
    expect(wovenFitted.chest.max).toBeLessThanOrEqual(8.0);
    expect(wovenFitted.bicep.min).toBe(5.0);

    // 2. Knit tees allow negative ease ONLY when stretchPct >= 20%
    const standardKnitSlim = resolveTargetEaseRanges({
      category: 'Tops',
      fabricClass: 'knit_jersey',
      stretchPct: 10,
      fitPref: 'slim',
    });
    expect(standardKnitSlim.chest.min).toBeGreaterThan(0);

    const highStretchKnitSlim = resolveTargetEaseRanges({
      category: 'Tops',
      fabricClass: 'athletic_stretch',
      stretchPct: 24,
      fitPref: 'slim',
    });
    expect(highStretchKnitSlim.chest.min).toBe(-2.0);

    // 3. Layering adds +3-5 (base), +8-12 (mid), +15-25 (heavy outerwear)
    const noLayer = resolveTargetEaseRanges({
      category: 'Outerwear',
      fabricClass: 'woven_non_stretch',
      stretchPct: 0,
      fitPref: 'regular',
      layering: 'none',
    });
    const heavyLayer = resolveTargetEaseRanges({
      category: 'Outerwear',
      fabricClass: 'woven_non_stretch',
      stretchPct: 0,
      fitPref: 'regular',
      layering: 'heavy_outerwear',
    });
    expect(heavyLayer.chest.ideal - noLayer.chest.ideal).toBe(20);

    // 4. Seated expansion warning fires for rigid bottoms < 2.5 cm waist or < 4.5 cm hip ease
    const warnings = buildRealWorldWarnings({
      zones: [
        { zone: 'Waist', garmentCm: 81.5, bodyCm: 80, easeCm: 1.5, status: 'snug', note: 'Snug' },
        { zone: 'Hips', garmentCm: 98.5, bodyCm: 95, easeCm: 3.5, status: 'snug', note: 'Snug' },
      ],
      category: 'Trousers',
      fabricClass: 'denim_rigid',
      stretchPct: 0,
      cottonShrinkRisk: true,
      chestRange: { min: 5, ideal: 8, max: 12 },
      waistRange: { min: 1.0, ideal: 2.0, max: 2.5 },
    });
    expect(warnings.some((w) => w.includes('Seated expansion alert'))).toBe(true);
    expect(warnings.some((w) => w.includes('Post-wash shrinkage risk'))).toBe(true);

    // 5. Outlier clamping emits friendly user prompt ("Let's double-check your chest measurement.")
    const outlierCheck = validateAnthropometricProportions({
      height: 175,
      chest: 170,
      waist: 78,
      hip: 95,
      shoulderWidth: 44,
      bicep: 31,
      torsoLength: 52,
      inseam: 79,
      weight: 72,
      fitPreference: 'regular',
      department: 'Men',
    });
    expect(outlierCheck.friendlyPrompts.some((p) => p.includes("Let's double-check your chest"))).toBe(true);
    expect(outlierCheck.clampedLock.chest).toBeLessThanOrEqual(138);
  });

  it('produces AptumFitVerdict, cross-brand matrix, silhouette ratios, and simplified AI Stylist picks', () => {
    const sampleLock = {
      height: 178,
      chest: 96,
      waist: 80,
      hip: 95,
      shoulderWidth: 45,
      bicep: 32,
      torsoLength: 52,
      inseam: 79,
      weight: 72,
      fitPreference: 'regular' as const,
      department: 'Men' as const,
    };

    const verdict = computeAptumVerdict(sampleLock, {
      brand: 'Zara',
      title: 'Structured 100% Cotton Oxford Shirt',
      category: 'Button-ups',
      garmentCut: 'regular',
      fabricType: 'woven',
      fabricStretchPct: 0,
      is100CottonNonPreShrunk: true,
      layering: 'none',
    });
    expect(verdict.recommendedSize).toBeTruthy();
    expect(verdict.confidenceScore).toBeGreaterThanOrEqual(40);
    expect(verdict.zoneDeltas.length).toBeGreaterThanOrEqual(3);
    expect(verdict.plainEnglishWhy.length).toBeGreaterThan(10);
    expect(verdict.silhouetteMatchScore).toBeGreaterThanOrEqual(65);
    expect(verdict.crossBrandSummary).toContain('Zara');

    const matrix = translateSizeAcrossBrands(sampleLock, 'tops');
    expect(matrix.brands.map((b) => b.brand)).toEqual(['Uniqlo', 'Zara', 'H&M', 'Cotton On']);
    expect(matrix.headline).toContain('Zara');

    const ratios = calculateBodyRatios(sampleLock);
    expect(ratios.shoulderToWaist).toBeGreaterThan(0.4);
    expect(ratios.torsoToInseam).toBeGreaterThan(0.5);
    const summary = buildSilhouetteProfileSummary(sampleLock);
    expect(summary.bestCuts.length).toBeGreaterThanOrEqual(3);

    const silMatch = evaluateGarmentSilhouette(sampleLock, {
      title: 'Boxy Cropped Heavy Tee',
      category: 'Tops',
      fitLabel: 'Boxy',
    });
    expect(silMatch.silhouetteMatchScore).toBeGreaterThanOrEqual(65);

    const styleBlueprint = buildLocalStyleElevation(sampleLock, {
      styleVibe: 'smart-casual',
      occasion: 'date',
    });
    expect(styleBlueprint.bestPieces).toHaveLength(3);
    expect(styleBlueprint.colorPalette.length).toBeGreaterThanOrEqual(4);
    expect(styleBlueprint.elevateFormula.top).not.toContain('Uniqlo');
    expect(styleBlueprint.elevateFormula.top).not.toMatch(/gsm/i);
  });

  it('orders everyday core staples ahead of jerseys, collabs, motorsport, kids items, and duplicate variants', () => {
    const dataset = createFounderSeedDataset();
    const brandById = new Map(dataset.brands.map((b) => [b.brand_id, b.name]));

    const menTops = dataset.products
      .filter((p) => {
        const gc = (p.gender_context || '').toLowerCase();
        return (gc === 'men' || gc === 'unisex') && getCatalogGroupForCategory(p.category) === 'Tops';
      })
      .map((product) => ({ product, brandName: brandById.get(product.brand_id) ?? '' }));

    const rankedTops = sortByPopularityThenAlphabetical(menTops);
    const top12Titles = rankedTops.slice(0, 12).map((e) => e.product.title.toLowerCase());
    expect(top12Titles[0]).toContain('airism cotton crew neck');
    for (const title of top12Titles) {
      expect(title).not.toMatch(/jersey|nba|celtics|motorsport|bmw|mclaren|anthony edwards|kerwin frost|junior|looney tunes|halloween|snoopy/);
    }
    // Cross-brand interleaving ensures multiple everyday brands appear in the first 6 cards
    const first6Brands = new Set(rankedTops.slice(0, 6).map((e) => e.brandName));
    expect(first6Brands.size).toBeGreaterThanOrEqual(5);

    // Pipe-suffixed color variants of the same Everlane tee are deferred instead of cluttering screen 1
    const everlaneScriptTop12 = rankedTops
      .slice(0, 12)
      .filter((e) => e.brandName === 'Everlane' && e.product.title.toLowerCase().startsWith('script tee'));
    expect(everlaneScriptTop12.length).toBeLessThanOrEqual(1);

    // Miscategorized men's "dress shirts" do not appear in Top 12 Women Dresses
    const womenDresses = dataset.products
      .filter((p) => {
        const gc = (p.gender_context || '').toLowerCase();
        return (gc === 'women' || gc === 'unisex') && getCatalogGroupForCategory(p.category) === 'Dresses';
      })
      .map((product) => ({ product, brandName: brandById.get(product.brand_id) ?? '' }));
    const rankedDresses = sortByPopularityThenAlphabetical(womenDresses);
    expect(
      rankedDresses.slice(0, 12).some((e) => /dress shirts?/i.test(e.product.title))
    ).toBe(false);
  });

  it('calibrates barefoot height from vertical landmarks & door-frame anchor while refusing cropped photos', () => {
    // 1. Cropped / non-full-body photo must NOT fabricate a guessed height
    const cropped = calibrateHeightFromLandmarks({
      is_full_body: false,
      crown_y: 80,
      chin_y: 260,
      heel_y: 999,
      direct_estimate_cm: 170,
      detected_department: 'Men',
    });
    expect(cropped.estimated_height_cm).toBeNull();
    expect(cropped.confidence).toBe('low');

    // 2. Full-body man standing beside a standard 203 cm door frame wearing 3 cm sneakers
    // Door frame spans y=100..900 (800 units => 203 cm). Person spans y=180..900 (720 units => 182.7 cm w/ shoes => ~179.7 cm barefoot).
    // Head spans y=180..271 (91 units => 7.91 heads * 22.8 - 3 = 177.4 cm barefoot).
    const doorAnchored = calibrateHeightFromLandmarks({
      is_full_body: true,
      crown_y: 180,
      chin_y: 271,
      heel_y: 900,
      apparent_shoe_sole_cm: 3,
      reference_object: 'door_frame',
      ref_top_y: 100,
      ref_bottom_y: 900,
      ref_real_height_cm: 203,
      direct_estimate_cm: 179,
      detected_department: 'Men',
    });
    expect(doorAnchored.confidence).toBe('high');
    expect(doorAnchored.estimated_height_cm).toBeGreaterThanOrEqual(177);
    expect(doorAnchored.estimated_height_cm).toBeLessThanOrEqual(181);
    expect(doorAnchored.note).toContain('door frame');

    // 3. Full-body woman with no reference object uses coordinate-computed cranial ratio minus sole
    // 7.4 heads * 21.5 - 2 = 157.1 cm
    const cranialOnly = calibrateHeightFromLandmarks({
      is_full_body: true,
      crown_y: 120,
      chin_y: 220,
      heel_y: 860,
      apparent_shoe_sole_cm: 2,
      reference_object: 'none',
      ref_top_y: 0,
      ref_bottom_y: 0,
      ref_real_height_cm: 0,
      direct_estimate_cm: 158,
      detected_department: 'Women',
    });
    expect(cranialOnly.confidence).toBe('medium');
    expect(cranialOnly.estimated_height_cm).toBeGreaterThanOrEqual(156);
    expect(cranialOnly.estimated_height_cm).toBeLessThanOrEqual(160);
  });

  it('converts and formats catalog prices across SGD, USD, MYR, and AUD and renders the selector defaulting to SGD', () => {
    expect(formatProductPrice(100, 'SGD')).toBe('S$100.00');
    expect(formatProductPrice(100, 'SGD', 'Check retailer', 'SGD')).toBe('S$100.00');
    expect(formatProductPrice(134, 'SGD', 'Check retailer', 'USD')).toBe('US$100.00');
    expect(formatProductPrice(88, 'SGD', 'Check retailer', 'AUD')).toBe('A$100.00');
    expect(formatProductPrice(30.3, 'SGD', 'Check retailer', 'MYR')).toBe('RM100.00');

    // Round-trip from non-SGD source storefront currency
    expect(convertPriceToCurrency(50, 'USD', 'USD')).toBe(50);
    expect(convertPriceToCurrency(50, 'AUD', 'AUD')).toBe(50);
    expect(formatProductPrice(null, 'SGD', 'Check site', 'MYR')).toBe('Check site');

    expect(getCurrencyDisplayName('SGD')).toBe('Singapore Dollars (SGD)');
    expect(getCurrencyDisplayName('USD')).toBe('US Dollars (USD)');
    expect(getCurrencyDisplayName('MYR')).toBe('Malaysian Ringgit (MYR)');
    expect(getCurrencyDisplayName('AUD')).toBe('Australian Dollars (AUD)');

    // Verify SSR renders the compact currency selector in the catalogue section with SGD/USD/MYR/AUD options
    const html = renderToString(React.createElement(App));
    expect(html).toContain('aria-label="Select currency"');
    expect(html).toContain('<option value="SGD" selected="">SGD</option>');
    expect(html).toContain('<option value="USD">USD</option>');
    expect(html).toContain('<option value="MYR">MYR</option>');
    expect(html).toContain('<option value="AUD">AUD</option>');
  });

  it('steps through product colours one by one for swipe gestures with wrap-around and default image detection', () => {
    const colors = ['black', 'navy', 'cream', 'olive'];
    const colorImages = {
      black: 'https://example.com/black.jpg',
      navy: 'https://example.com/navy.jpg',
      cream: 'https://example.com/cream.jpg',
      olive: 'https://example.com/olive.jpg',
    };

    // Detects active index from default image URL when no swatch is selected yet
    expect(resolveActiveColorIndex(colors, null, colorImages.navy, colorImages)).toBe(1);
    expect(stepProductColor(colors, null, 1, colorImages.navy, colorImages)).toBe('cream');

    // Steps forward one by one and wraps cleanly
    expect(stepProductColor(colors, 'black', 1)).toBe('navy');
    expect(stepProductColor(colors, 'navy', 1)).toBe('cream');
    expect(stepProductColor(colors, 'cream', 1)).toBe('olive');
    expect(stepProductColor(colors, 'olive', 1)).toBe('black');

    // Steps backward one by one and wraps cleanly
    expect(stepProductColor(colors, 'black', -1)).toBe('olive');
    expect(stepProductColor(colors, 'olive', -1)).toBe('cream');

    // Single-colour product stays on its sole colour
    expect(stepProductColor(['black'], 'black', 1)).toBe('black');
  });

  it('maps logo-cleaned catalog photos to existing static assets and leaves unflagged photos untouched', () => {
    const entries = Object.entries(CLEANED_IMAGE_OVERRIDES);
    expect(entries.length).toBeGreaterThanOrEqual(80);

    for (const [remoteUrl, localPath] of entries) {
      expect(remoteUrl.startsWith('https://')).toBe(true);
      expect(localPath.startsWith('/cleaned-photos/')).toBe(true);
      expect(resolveCleanedImageUrl(remoteUrl)).toBe(localPath);
      expect(fs.existsSync(path.join(process.cwd(), 'public', localPath))).toBe(true);
    }

    // Specific user-highlighted examples resolve to cleaned local photos
    expect(
      resolveCleanedImageUrl(
        'https://image.uniqlo.com/UQ/ST3/AsianCommon/imagesgoods/465185/item/goods_52_465185_3x4.jpg'
      )
    ).toBe('/cleaned-photos/uniqlo/goods_52_465185_3x4.jpg');
    expect(
      resolveCleanedImageUrl(
        'https://image.uniqlo.com/UQ/ST3/AsianCommon/imagesgoods/482304/item/goods_63_482304_3x4.jpg'
      )
    ).toBe('/cleaned-photos/uniqlo/goods_63_482304_3x4.jpg');
    expect(
      resolveCleanedImageUrl(
        'https://cdn.shopify.com/s/files/1/0955/4906/3468/files/RW22_3_1_3_1290_1720_b82af875-1add-439d-96f8-09ada64b8c92.jpg?v=1793851377'
      )
    ).toBe('/cleaned-photos/giordano/gio_men_polo_midnight_jade.jpg');

    // Non-flagged listing URLs pass through untouched
    const cleanUrl = 'https://image.uniqlo.com/UQ/ST3/AsianCommon/imagesgoods/489227/item/goods_60_489227_3x4.jpg';
    expect(resolveCleanedImageUrl(cleanUrl)).toBe(cleanUrl);
  });

  it('evaluates Check Any Item honestly across measured vs visual modes and renders collapsed by default', () => {
    // 1. Collapsed by default in SSR with clean trigger label
    const html = renderToString(React.createElement(App));
    expect(html).toContain('Check Any Item (Beta)');
    expect(html).toContain('aria-expanded="false"');

    // 2. Quick height/weight fallback when no saved APTUM Fit Profile exists
    const quickBaseline = resolveCheckBodyBaseline(null, {
      heightCm: 175,
      weightKg: 70,
      preference: 'regular',
    });
    expect(quickBaseline).not.toBeNull();
    expect(quickBaseline!.source).toBe('quick_input');
    expect(quickBaseline!.chestCm).toBeGreaterThan(85);

    // 3. Pasted measurement text auto-extraction (flat pit-to-pit + length + shoulder + cut)
    const parsed = parsePastedMeasurements(
      'Pit to pit: 54cm, Length: 71cm, Shoulder: 47cm, Size L Boxy'
    );
    expect(parsed.chestCm).toBe(54);
    expect(parsed.chestMode).toBe('pit_to_pit');
    expect(parsed.lengthCm).toBe(71);
    expect(parsed.shoulderCm).toBe(47);
    expect(parsed.taggedSize).toBe('L');
    expect(parsed.brandCut).toBe('boxy');

    // 4. Measured Match mode (flat 54cm = 108cm full vs 96cm chest -> +12cm regular sweet spot)
    const savedBaseline = resolveCheckBodyBaseline({
      profile_id: 'p_check',
      name: 'Test Fit',
      department: 'Men',
      height_cm: 176,
      chest_cm: 96,
      waist_cm: 80,
      hips_cm: 95,
      inseam_cm: 79,
      shoulder_width_cm: 45,
      preference: 'regular',
      updated_at: '2026-12-27T00:00:00Z',
      local_only_consent: true,
    })!;

    const measuredResult = evaluateAnyItemFit(savedBaseline, {
      chestCm: 54,
      chestMode: 'auto',
      lengthCm: 71,
      shoulderCm: 47,
      brandCut: 'regular',
      measurementSource: 'manual',
    });
    expect(measuredResult.accuracyMode).toBe('high_measured');
    expect(measuredResult.accuracyLabel).toBe('High Confidence (Measured Match)');
    expect(measuredResult.resolvedGarmentChestCm).toBe(108);
    expect(measuredResult.chestEaseCm).toBe(12);
    expect(measuredResult.breakdown).toHaveLength(4);

    // 5. Tight chest produces blunt size-up verdict
    const tightResult = evaluateAnyItemFit(savedBaseline, {
      chestCm: 48, // 96 cm full -> 0 cm ease on 96 cm chest
      chestMode: 'auto',
      lengthCm: 70,
      brandCut: 'slim',
      measurementSource: 'manual',
    });
    expect(tightResult.sizeAction).toBe('size_up');
    expect(tightResult.verdict.toLowerCase()).toContain('size up');

    // 6. Unmeasured photo-only mode MUST show Estimated Visual Check with honest caveat
    const visualOnlyResult = evaluateAnyItemFit(savedBaseline, {
      brandCut: 'asian_cut',
      taggedSize: 'M',
      hasUploadedImage: true,
      measurementSource: 'none',
    });
    expect(visualOnlyResult.accuracyMode).toBe('estimated_visual');
    expect(visualOnlyResult.accuracyLabel).toBe('Estimated Visual Check (No Measurements)');
    expect(visualOnlyResult.accuracyCaveat).toContain('cannot guarantee exact cm fit');
    expect(visualOnlyResult.breakdown).toHaveLength(4);

    // 7. Automatically selects best-fitting size from a store's link-extracted scale
    const storeRows = [
      { sizeLabel: 'S', chestCm: 50, chestIsFlat: true, lengthCm: 67, shoulderCm: 44 },
      { sizeLabel: 'M', chestCm: 54, chestIsFlat: true, lengthCm: 70, shoulderCm: 46 },
      { sizeLabel: 'L', chestCm: 58, chestIsFlat: true, lengthCm: 73, shoulderCm: 48 },
    ];
    const picked = pickBestChartRow(storeRows, savedBaseline);
    expect(picked?.sizeLabel).toBe('M');
  });

  it('validates public product URLs strictly and rejects unsafe schemes, local/private hosts, credentials, and non-standard ports', () => {
    const validFull = validatePublicProductUrl(
      'https://www.uniqlo.com/sg/en/products/E465185-000/00?utm_source=ig&colorDisplayCode=52#top'
    );
    expect(validFull.ok).toBe(true);
    if (validFull.ok) {
      expect(validFull.url).toBe(
        'https://www.uniqlo.com/sg/en/products/E465185-000/00?colorDisplayCode=52'
      );
    }

    const domainFirst = validatePublicProductUrl('cos.com/en-sg/men/t-shirts/product.html');
    expect(domainFirst.ok).toBe(true);
    if (domainFirst.ok) {
      expect(domainFirst.url).toBe('https://cos.com/en-sg/men/t-shirts/product.html');
    }

    const blockedCases = [
      '',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'http://localhost:3000/api/check-item-link',
      'http://127.0.0.1/secret',
      'http://169.254.169.254/latest/meta-data/',
      'http://10.0.0.1/admin',
      'http://192.168.1.1/',
      'http://[::1]/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'https://user:pass@www.uniqlo.com/sg/',
      'https://www.uniqlo.com:8443/sg/',
    ];
    for (const bad of blockedCases) {
      const check = validatePublicProductUrl(bad);
      expect(check.ok).toBe(false);
    }

    // DNS resolved IP checks block loopback, RFC1918, CGNAT, cloud metadata, and private IPv6
    for (const privIp of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.42',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      'fe80::1',
      'fc00::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ]) {
      expect(isPrivateOrReservedIp(privIp)).toBe(true);
    }
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
    expect(isPrivateOrReservedIp('2606:2800:220:1:248:1893:25c8:1946')).toBe(false);
  });

  it('extracts size charts from hidden modals, Shopify Avada app JSON, and evaluates Height x Weight charts accurately', () => {
    // 1. Hidden modal table (Wearcode pattern)
    const hiddenModalHtml = `
      <html><head><title>Box-Cut Tee</title><meta property="og:site_name" content="Wearcode"/></head>
      <body>
        <h1>Custom Box-Cut Tee</h1>
        <div role="dialog" hidden>
          <p>Product measurements (cm)</p>
          <table>
            <thead><tr><th>Size</th><th>S</th><th>M</th><th>L</th></tr></thead>
            <tbody>
              <tr><th>Length</th><td>72</td><td>74.5</td><td>77</td></tr>
              <tr><th>Width</th><td>56</td><td>61</td><td>66</td></tr>
            </tbody>
          </table>
        </div>
      </body></html>
    `;
    const modalDigest = extractProductSizingDigest(hiddenModalHtml, 'https://wearcode.fr/en/shop/box-tee');
    expect(modalDigest.hasNumericSizingSignal).toBe(true);
    expect(modalDigest.sizingTablesText.length).toBe(1);
    expect(modalDigest.sizingTablesText[0]).toContain('56 | 61 | 66');

    // 2. Embedded Shopify Avada / Mageplaza size chart app JSON (GRAYE Studio pattern)
    const avadaHtml = `
      <html><head><title>Cupro Tee</title></head><body>
        <script type="application/json" class="mpSizeChart-script">
          ${JSON.stringify({
            product: { id: 999111, title: 'Cupro Tee' },
            campaignsList: [
              [
                {
                  name: 'Cupro Tee',
                  status: true,
                  productIds: [999111],
                  contentConfigs: [
                    {
                      typeConfig: 'advanced_table',
                      tableData: {
                        columns: [
                          { id: 'c1', name: '', order: 0 },
                          { id: 'c2', name: 'S', order: 1 },
                          { id: 'c3', name: 'M', order: 2 },
                        ],
                        rows: [
                          { order: 0, c1: 'Chest', c2: '52', c3: '54' },
                          { order: 1, c1: 'Length', c2: '68.5', c3: '70' },
                        ],
                      },
                    },
                  ],
                },
              ],
            ],
          })}
        </script>
      </body></html>
    `;
    const avadaDigest = extractProductSizingDigest(avadaHtml, 'https://grayestudio.com/products/cupro-tee');
    expect(avadaDigest.hasNumericSizingSignal).toBe(true);
    expect(avadaDigest.sizingTablesText[0]).toContain('Chest | 52 | 54');

    // 3. Height x Weight chart selection & verdict (YoungLA pattern)
    const baseline = resolveCheckBodyBaseline(null, {
      heightCm: 178,
      weightKg: 74,
      preference: 'regular',
    })!;
    const hwRows = [
      { sizeLabel: 'S', chestCm: null, lengthCm: null, shoulderCm: null, heightMinCm: 155, heightMaxCm: 175, weightMinKg: 50, weightMaxKg: 66 },
      { sizeLabel: 'M', chestCm: null, lengthCm: null, shoulderCm: null, heightMinCm: 168, heightMaxCm: 185, weightMinKg: 68, weightMaxKg: 80 },
      { sizeLabel: 'L', chestCm: null, lengthCm: null, shoulderCm: null, heightMinCm: 172, heightMaxCm: 195, weightMinKg: 80, weightMaxKg: 94 },
    ];
    const bestHw = pickBestChartRow(hwRows, baseline, undefined, 'height_weight', 'oversized');
    expect(bestHw?.sizeLabel).toBe('M');
    const hwResult = evaluateAnyItemFit(baseline, {
      taggedSize: 'M',
      brandCut: 'oversized',
      measurementSource: 'chart_ocr',
      measurementType: 'height_weight',
      heightMinCm: 168,
      heightMaxCm: 185,
      weightMinKg: 68,
      weightMaxKg: 80,
    });
    expect(hwResult.accuracyMode).toBe('high_measured');
    expect(hwResult.sizeAction).toBe('keep');
    expect(hwResult.verdict).toContain('Size M');
  });

  it('accurately scales tall/heavy builds (200 cm / 120 kg) and boxy garment cuts instead of recommending M', () => {
    const wearcodeBoxCutRows = [
      { sizeLabel: 'S', chestCm: 56, chestIsFlat: true, lengthCm: 72, shoulderCm: null },
      { sizeLabel: 'M', chestCm: 61, chestIsFlat: true, lengthCm: 74.5, shoulderCm: null },
      { sizeLabel: 'L', chestCm: 66, chestIsFlat: true, lengthCm: 77, shoulderCm: null },
      { sizeLabel: 'XL', chestCm: 71, chestIsFlat: true, lengthCm: 79.5, shoulderCm: null },
      { sizeLabel: '2XL', chestCm: 76, chestIsFlat: true, lengthCm: 82.5, shoulderCm: null },
      { sizeLabel: '3XL', chestCm: 81.5, chestIsFlat: true, lengthCm: 85, shoulderCm: null },
      { sizeLabel: '4XL', chestCm: 86.5, chestIsFlat: true, lengthCm: 87, shoulderCm: null },
    ];

    const tallHeavyRegular = resolveCheckBodyBaseline(null, {
      heightCm: 200,
      weightKg: 120,
      preference: 'regular',
      department: 'Unisex',
    })!;
    expect(tallHeavyRegular.chestCm).toBeGreaterThanOrEqual(116);
    expect(tallHeavyRegular.chestCm).toBeLessThanOrEqual(123);

    const bestRegular = pickBestChartRow(
      wearcodeBoxCutRows,
      tallHeavyRegular,
      undefined,
      'garment',
      'boxy'
    );
    expect(bestRegular?.sizeLabel).toBe('XL');

    const tallHeavyOversized = resolveCheckBodyBaseline(null, {
      heightCm: 200,
      weightKg: 120,
      preference: 'oversized',
      department: 'Unisex',
    })!;
    const bestOversized = pickBestChartRow(
      wearcodeBoxCutRows,
      tallHeavyOversized,
      undefined,
      'garment',
      'boxy'
    );
    expect(bestOversized?.sizeLabel).toBe('2XL');

    // Selecting Size M for a 200 cm / 120 kg build must explicitly warn to size up
    const evalM = evaluateAnyItemFit(tallHeavyRegular, {
      chestCm: 61,
      chestMode: 'pit_to_pit',
      lengthCm: 74.5,
      taggedSize: 'M',
      brandCut: 'boxy',
      measurementSource: 'chart_ocr',
      measurementType: 'garment',
    });
    expect(evalM.sizeAction).toBe('size_up');
    expect(evalM.verdict).toContain('Size up');

    // Selecting XL for 200 cm / 120 kg must confirm keep
    const evalXL = evaluateAnyItemFit(tallHeavyRegular, {
      chestCm: 71,
      chestMode: 'pit_to_pit',
      lengthCm: 79.5,
      taggedSize: 'XL',
      brandCut: 'boxy',
      measurementSource: 'chart_ocr',
      measurementType: 'garment',
    });
    expect(evalXL.sizeAction).toBe('keep');

    // Broad athletic 185 cm / 95 kg build gets L on Wearcode Box-Cut (not M)
    const athleticBuild = resolveCheckBodyBaseline(null, {
      heightCm: 185,
      weightKg: 95,
      preference: 'regular',
      department: 'Unisex',
    })!;
    expect(
      pickBestChartRow(wearcodeBoxCutRows, athleticBuild, undefined, 'garment', 'boxy')?.sizeLabel
    ).toBe('L');
  });

  it('evaluates bottoms (waist + hips + inseam), outerwear layering ease, and dresses accurately across builds', () => {
    // 1. Garment flat-waist/hips/inseam trousers chart across 4 builds
    const trouserRows = [
      { sizeLabel: 'XS', chestCm: null, waistCm: 36, waistIsFlat: true, hipsCm: 46, hipsIsFlat: true, lengthCm: 99, shoulderCm: null, inseamCm: 71 },
      { sizeLabel: 'S', chestCm: null, waistCm: 39, waistIsFlat: true, hipsCm: 49, hipsIsFlat: true, lengthCm: 101, shoulderCm: null, inseamCm: 73 },
      { sizeLabel: 'M', chestCm: null, waistCm: 42, waistIsFlat: true, hipsCm: 52, hipsIsFlat: true, lengthCm: 103, shoulderCm: null, inseamCm: 75 },
      { sizeLabel: 'L', chestCm: null, waistCm: 46, waistIsFlat: true, hipsCm: 56, hipsIsFlat: true, lengthCm: 105, shoulderCm: null, inseamCm: 77 },
      { sizeLabel: 'XL', chestCm: null, waistCm: 51, waistIsFlat: true, hipsCm: 61, hipsIsFlat: true, lengthCm: 108, shoulderCm: null, inseamCm: 80 },
      { sizeLabel: '2XL', chestCm: null, waistCm: 56, waistIsFlat: true, hipsCm: 66, hipsIsFlat: true, lengthCm: 111, shoulderCm: null, inseamCm: 82 },
    ];

    const smallBuild = resolveCheckBodyBaseline(null, { heightCm: 160, weightKg: 52, preference: 'regular', department: 'Men' })!;
    const avgBuild = resolveCheckBodyBaseline(null, { heightCm: 175, weightKg: 70, preference: 'regular', department: 'Men' })!;
    const broadBuild = resolveCheckBodyBaseline(null, { heightCm: 185, weightKg: 95, preference: 'regular', department: 'Men' })!;
    const tallHeavy = resolveCheckBodyBaseline(null, { heightCm: 200, weightKg: 120, preference: 'regular', department: 'Men' })!;

    expect(['XS', 'S']).toContain(
      pickBestChartRow(trouserRows, smallBuild, undefined, 'garment', 'regular', 'bottom')?.sizeLabel
    );
    expect(['S', 'M']).toContain(
      pickBestChartRow(trouserRows, avgBuild, undefined, 'garment', 'regular', 'bottom')?.sizeLabel
    );
    expect(['L', 'XL']).toContain(
      pickBestChartRow(trouserRows, broadBuild, undefined, 'garment', 'regular', 'bottom')?.sizeLabel
    );
    expect(['XL', '2XL']).toContain(
      pickBestChartRow(trouserRows, tallHeavy, undefined, 'garment', 'regular', 'bottom')?.sizeLabel
    );

    // Putting 200 cm / 120 kg into Size M trousers (84 cm waist) MUST warn to size up & show bottom breakdown rows
    const tightTrouserEval = evaluateAnyItemFit(tallHeavy, {
      garmentCategory: 'bottom',
      waistCm: 42,
      waistIsFlat: true,
      hipsCm: 52,
      hipsIsFlat: true,
      inseamCm: 75,
      taggedSize: 'M',
      brandCut: 'regular',
      measurementSource: 'chart_ocr',
      measurementType: 'garment',
    });
    expect(tightTrouserEval.sizeAction).toBe('size_up');
    expect(tightTrouserEval.breakdown[0].label).toBe('Waist');
    expect(tightTrouserEval.breakdown[1].label).toBe('Hips / Seat');
    expect(tightTrouserEval.breakdown[2].label).toBe('Inseam / Leg length');

    // 2. Outerwear requires extra layering ease (+4.5 cm) over the same chest
    const jacketRows = [
      { sizeLabel: 'S', chestCm: 53, chestIsFlat: true, lengthCm: 69, shoulderCm: 45 },
      { sizeLabel: 'M', chestCm: 56.5, chestIsFlat: true, lengthCm: 70.5, shoulderCm: 47 },
      { sizeLabel: 'L', chestCm: 60.5, chestIsFlat: true, lengthCm: 72, shoulderCm: 49 },
    ];
    const topPick = pickBestChartRow(jacketRows, avgBuild, undefined, 'garment', 'regular', 'top');
    const outerwearPick = pickBestChartRow(jacketRows, avgBuild, undefined, 'garment', 'regular', 'outerwear');
    expect(topPick?.sizeLabel).toBe('S');
    expect(outerwearPick?.sizeLabel).toBe('M');

    // 3. Dress evaluation guards tight waist/hips even when bust matches
    const womenBuild = resolveCheckBodyBaseline({
      profile_id: 'w_dress_test',
      name: 'Dress Test',
      department: 'Women',
      height_cm: 165,
      weight_kg: 62,
      chest_cm: 88,
      waist_cm: 76,
      hips_cm: 102,
      inseam_cm: 73,
      preference: 'regular',
      updated_at: '2026-12-28T00:00:00Z',
      local_only_consent: true,
    })!;
    const tightHipDress = evaluateAnyItemFit(womenBuild, {
      garmentCategory: 'dress',
      chestCm: 88,
      waistCm: 68,
      hipsCm: 92,
      taggedSize: 'S',
      brandCut: 'regular',
      measurementSource: 'chart_ocr',
      measurementType: 'body',
    });
    expect(tightHipDress.sizeAction).toBe('size_up');
    expect(tightHipDress.verdict.toLowerCase()).toContain('size up');
  });

  it('normalizes unconverted inch charts, preserves flat-chest flags across 3XL/4XL, and guarantees zero stale state reuse', () => {
    // 1. Unconverted inch top chart auto-rescues into cm with chestIsFlat=true
    const rescued = normalizeExtractedLinkRows(
      [
        { sizeLabel: 'S', chestCm: 20, chestIsFlat: false, lengthCm: 27, shoulderCm: 17.5 },
        { sizeLabel: 'M', chestCm: 22, chestIsFlat: false, lengthCm: 28, shoulderCm: 18.5 },
        { sizeLabel: 'L', chestCm: 24, chestIsFlat: false, lengthCm: 29, shoulderCm: 19.5 },
      ],
      'garment',
      'top'
    );
    expect(rescued).toHaveLength(3);
    expect(rescued[0].chestCm).toBe(50.8);
    expect(rescued[0].lengthCm).toBe(68.6);
    expect(rescued.every((r) => r.chestIsFlat === true)).toBe(true);

    // 2. Chart-wide flat consistency: 3XL (81.5 cm) and 4XL (86.5 cm) stay flat instead of flipping to full
    const flatConsistent = normalizeExtractedLinkRows(
      [
        { sizeLabel: 'S', chestCm: 56, chestIsFlat: true, lengthCm: 72, shoulderCm: null },
        { sizeLabel: 'M', chestCm: 61, chestIsFlat: true, lengthCm: 74.5, shoulderCm: null },
        { sizeLabel: 'L', chestCm: 66, chestIsFlat: true, lengthCm: 77, shoulderCm: null },
        { sizeLabel: 'XL', chestCm: 71, chestIsFlat: true, lengthCm: 79.5, shoulderCm: null },
        { sizeLabel: '2XL', chestCm: 76, chestIsFlat: false, lengthCm: 82.5, shoulderCm: null },
        { sizeLabel: '3XL', chestCm: 81.5, chestIsFlat: false, lengthCm: 85, shoulderCm: null },
        { sizeLabel: '4XL', chestCm: 86.5, chestIsFlat: false, lengthCm: 87, shoulderCm: null },
      ],
      'garment',
      'top'
    );
    expect(flatConsistent.every((r) => r.chestIsFlat === true)).toBe(true);

    // 3. Pure live reactivity across sequential body changes with zero stale bleed
    const b175 = resolveCheckBodyBaseline(null, { heightCm: 175, weightKg: 70, preference: 'regular' })!;
    const b200 = resolveCheckBodyBaseline(null, { heightCm: 200, weightKg: 120, preference: 'regular' })!;
    const b160 = resolveCheckBodyBaseline(null, { heightCm: 160, weightKg: 52, preference: 'regular' })!;

    expect(pickBestChartRow(flatConsistent, b175, undefined, 'garment', 'boxy')?.sizeLabel).toBe('S');
    expect(pickBestChartRow(flatConsistent, b200, undefined, 'garment', 'boxy')?.sizeLabel).toBe('XL');
    expect(pickBestChartRow(flatConsistent, b160, undefined, 'garment', 'boxy')?.sizeLabel).toBe('S');

    // 4. Server cache clear helper works & accordion component never persists volatile item measurements to storage
    clearLinkResultCache();
    const accordionSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CheckAnyItemAccordion.tsx'),
      'utf8'
    );
    expect(accordionSource).not.toContain('localStorage');
    expect(accordionSource).not.toContain('sessionStorage');
    expect(accordionSource).toContain("cache: 'no-store'");
    expect(accordionSource).toContain('refresh: shouldRefresh');
  });
});




import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import App from '../App';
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
  convertToCm,
  evaluateBodyProfileCompatibility,
  formatProductPrice,
  getGarmentFitGuidance,
  getPublicSizingStatus,
  sanitizeRetailerUrl,
} from './sizingEngine';
import {
  BRAND_CALIBRATION_SPECS,
  calibrateVisionEstimate,
  computeBmiVolumePrior,
  ramanujanEllipseFromAxes,
  ramanujanEllipsePerimeter,
  triangulateBrandAnchors,
} from './aptumAnthropometrics';
import { getAvailableColors, resolveColorSwatch } from './colorSwatches';
import { matchesCatalogQuery, matchesFitCutFilter, searchCatalogProducts } from './catalogSearch';
import { isDirectProductPageUrl, isExactProductDetailUrl } from './retailerLinks';
import { getStudioAssetKey, getStudioLookbookImage } from './studioLookbook';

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

  it('maintains 100% verified sizing coverage, exact single-item PDP URLs, 100% official store image URLs, and 100% per-color photo parity across all 1,152 products', () => {
    const dataset = createFounderSeedDataset();
    expect(dataset.products.length).toBe(1152);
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
    expect(verifiedCount).toBe(1152);
    expect(officialPhotoCount).toBe(1152);
    expect(colorSwapCount).toBeGreaterThanOrEqual(550);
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

    // Rich varieties of baggy jeans, crop tops, and new SG/global sportswear brands
    expect(searchCatalogProducts(entries, 'baggy jeans').items.length).toBeGreaterThanOrEqual(25);
    expect(searchCatalogProducts(entries, 'crop top').items.length).toBeGreaterThanOrEqual(25);
    expect(searchCatalogProducts(entries, 'adidas').items.length).toBeGreaterThanOrEqual(20);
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
        !t.includes('zip up')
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
      expect(html).not.toContain('Cross-Brand Preview');
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});

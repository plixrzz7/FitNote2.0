import { convertToCm } from '../lib/sizingEngine.ts';
import type { FitNoteDataset, Measurement, MeasurementType, MeasurementUnit, Product } from '../types/fitnote.ts';
import {
  WARDROBE_EXPANSION_BRANDS,
  WARDROBE_EXPANSION_RETAILERS,
} from './aptumWardrobeExpansion.ts';
import {
  ATELIER_EXPANSION_BRANDS,
  ATELIER_EXPANSION_RETAILERS,
} from './atelierCatalogExpansion.ts';
import {
  EVERYDAY_BRANDS,
  EVERYDAY_RETAILERS,
} from './everydayEssentialsCatalog.ts';
import {
  EXPANDED_BRANDS,
  EXPANDED_RETAILERS,
} from './expandedGlobalCatalog.ts';
import {
  GLOBAL_VERIFIED_BRANDS,
  GLOBAL_VERIFIED_RETAILERS,
  createGlobalVerifiedProducts,
} from './globalVerifiedCatalog.ts';
import {
  EXTRA_VERIFIED_BRANDS,
  EXTRA_VERIFIED_RETAILERS,
  createLiveVerifiedProducts,
} from './liveVerifiedCatalog.ts';
import { createOfficialBrandCharts } from './officialBrandCharts.ts';
import { createRestoredBrandProducts } from './restoredBrandCatalog.ts';
import { createStreetEssentialsProducts } from './streetEssentialsVerifiedCatalog.ts';

function makeMeasurement(
  id: string,
  chartId: string,
  sizeLabel: string,
  name: string,
  type: MeasurementType,
  point: string,
  rawValue: number,
  rawUnit: MeasurementUnit = 'cm'
): Measurement {
  return {
    measurement_id: id,
    chart_id: chartId,
    size_label: sizeLabel,
    measurement_name: name,
    measurement_type: type,
    measurement_point: point,
    raw_value: rawValue,
    raw_unit: rawUnit,
    normalized_cm: convertToCm(rawValue, rawUnit),
  };
}

/**
 * APTUM Live-Verified Global & Singapore Catalog Dataset:
 * - 779 real, live-verified retail products across 29 live storefronts (SG + Global)
 * - 100% direct single-item Product Detail Page (PDP) URLs (live-verified)
 * - Official store product photography, local pricing (SGD / USD / GBP), and cut/fabric metadata
 * - 3 item-level verified pilot garment charts + 57 official brand size charts
 */
export function createFounderSeedDataset(): FitNoteDataset {
  const products: Product[] = [
    ...createLiveVerifiedProducts(),
    ...createGlobalVerifiedProducts(),
    ...createStreetEssentialsProducts(),
    ...createRestoredBrandProducts(),
  ];
  const officialBrandData = createOfficialBrandCharts();
  const liveCottonOnBodyUrl =
    products.find((p) => p.product_id === 'cottonon-6340278-02')?.product_url ??
    'https://cottonon.com/SG/ultra-soft-fitted-tshirt/6338222-58.html';

  return {
    schema_version: '3.0.0',
    brands: [
      {
        brand_id: 'brand_uniqlo',
        name: 'Uniqlo',
        market: 'SG',
        website: 'https://www.uniqlo.com/sg/en/',
        sizing_systems: ['XS–XL (SG/Asia)'],
        notes: 'Publishes finished-garment body width (flat, armpit-to-armpit) on selected product pages.',
      },
      {
        brand_id: 'brand_cotton_on',
        name: 'Cotton On',
        market: 'SG',
        website: 'https://cottonon.com/SG/',
        sizing_systems: ['XS–XL (AU/SG)'],
        notes: 'Garment charts often list full bust circumference rather than flat width.',
      },
      {
        brand_id: 'brand_cotton_on_body',
        name: 'Cotton On Body',
        market: 'SG',
        website: 'https://cottonon.com/SG/',
        sizing_systems: ['XS–L (AU/SG)'],
        notes: 'Active & fitted basics line under Cotton On; bust circumference published in cm.',
      },
      {
        brand_id: 'brand_love_bonito',
        name: 'Love, Bonito',
        market: 'SG',
        website: 'https://www.lovebonito.com/sg',
        sizing_systems: ['XXS–XXL (SG)'],
        notes: 'Singapore womenswear brand tailored for Asian proportions; links to official SG general size chart.',
      },
      {
        brand_id: 'brand_btv',
        name: 'Beyond The Vines',
        market: 'SG',
        website: 'https://www.beyondthevines.com/',
        sizing_systems: ['XXS–XL'],
        notes: 'Singapore design studio known for boxy and utilitarian silhouettes.',
      },
      {
        brand_id: 'brand_osn',
        name: 'Our Second Nature',
        market: 'SG',
        website: 'https://oursecondnature.com/',
        sizing_systems: ['XS–XL (SG)', 'Petite'],
        notes: 'Singapore everyday apparel label; offers Petite lengths on selected bottoms.',
      },
      {
        brand_id: 'brand_hm',
        name: 'H&M',
        market: 'SG',
        website: 'https://www2.hm.com/en_sg/index.html',
        sizing_systems: ['XS–XL', 'EU'],
        notes: 'Official H&M EU/SG body size guide retained for cross-brand calibration.',
      },
      {
        brand_id: 'brand_zara',
        name: 'Zara',
        market: 'SG',
        website: 'https://www.zara.com/sg/',
        sizing_systems: ['XS–XXL', 'EU'],
        notes: 'Official Zara EU/SG body size guide retained for cross-brand calibration.',
      },
      ...EXPANDED_BRANDS,
      ...WARDROBE_EXPANSION_BRANDS,
      ...EVERYDAY_BRANDS,
      ...ATELIER_EXPANSION_BRANDS,
      ...EXTRA_VERIFIED_BRANDS,
      ...GLOBAL_VERIFIED_BRANDS,
    ],
    retailers: [
      {
        retailer_id: 'ret_uniqlo_sg',
        name: 'UNIQLO Singapore',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://www.uniqlo.com/sg/en/',
        integration_status: 'pilot_manual',
      },
      {
        retailer_id: 'ret_cottonon_sg',
        name: 'Cotton On Singapore',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://cottonon.com/SG/',
        integration_status: 'pilot_manual',
      },
      {
        retailer_id: 'ret_lovebonito_sg',
        name: 'Love, Bonito SG',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://www.lovebonito.com/sg',
        integration_status: 'research_snapshot',
      },
      {
        retailer_id: 'ret_btv_sg',
        name: 'Beyond The Vines',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://www.beyondthevines.com/',
        integration_status: 'research_snapshot',
      },
      {
        retailer_id: 'ret_osn_sg',
        name: 'Our Second Nature',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://oursecondnature.com/',
        integration_status: 'research_snapshot',
      },
      {
        retailer_id: 'ret_hm_sg',
        name: 'H&M Singapore',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://www2.hm.com/en_sg/index.html',
        integration_status: 'research_snapshot',
      },
      {
        retailer_id: 'ret_zara_sg',
        name: 'Zara Singapore',
        market: 'SG',
        product_feed_type: 'manual_snapshot',
        terms_url: 'https://www.zara.com/sg/',
        integration_status: 'research_snapshot',
      },
      ...EXPANDED_RETAILERS,
      ...WARDROBE_EXPANSION_RETAILERS,
      ...EVERYDAY_RETAILERS,
      ...ATELIER_EXPANSION_RETAILERS,
      ...EXTRA_VERIFIED_RETAILERS,
      ...GLOBAL_VERIFIED_RETAILERS,
    ],
    products,
    variants: [
      ...['XS', 'S', 'M', 'L', 'XL'].map((sz) => ({
        variant_id: `var_uniqlo_489227_${sz}`,
        product_id: 'uniqlo-489227-000-01',
        retailer_variant_id: `E489227-000/01-${sz}`,
        size_label: sz,
        size_system: 'SG/Asia',
        size_type: 'regular' as const,
        colour: 'See retailer',
        availability: 'unverified_snapshot' as const,
      })),
      ...['XS', 'S', 'M', 'L', 'XL'].map((sz) => ({
        variant_id: `var_co_2061186_${sz}`,
        product_id: 'cottonon-2061186-02',
        retailer_variant_id: `2061186-02-${sz}`,
        size_label: sz,
        size_system: 'AU/SG',
        size_type: 'regular' as const,
        colour: 'See retailer',
        availability: 'unverified_snapshot' as const,
      })),
      ...['XS', 'S', 'M', 'L'].map((sz) => ({
        variant_id: `var_co_6340278_${sz}`,
        product_id: 'cottonon-6340278-02',
        retailer_variant_id: `6338222-58-${sz}`,
        size_label: sz,
        size_system: 'AU/SG',
        size_type: 'regular' as const,
        colour: 'See retailer',
        availability: 'unverified_snapshot' as const,
      })),
    ],
    size_charts: [
      {
        chart_id: 'chart_uniqlo_489227_000_01',
        brand_id: 'brand_uniqlo',
        product_id: 'uniqlo-489227-000-01',
        category: 'Tops',
        market: 'SG',
        chart_scope: 'product_garment_chart',
        measurement_type: 'flat_lay',
        source_url: 'https://www.uniqlo.com/sg/en/products/E489227-000/01',
        source_type: 'official_product_page',
        source_checked_at: '2026-12-20',
        reviewer: 'APTUM Research Audit',
        verification_status: 'verified_official',
        version: 1,
        conversion_rule: 'none',
        notes: 'Body width (flat, armpit-to-armpit), body length, and shoulder width checked against official UNIQLO Singapore product page.',
        data_origin: 'verified_pilot',
      },
      {
        chart_id: 'chart_cottonon_2061186_02',
        brand_id: 'brand_cotton_on',
        product_id: 'cottonon-2061186-02',
        category: 'Tops',
        market: 'SG',
        chart_scope: 'product_garment_chart',
        measurement_type: 'finished_garment',
        source_url: 'https://cottonon.com/SG/everyday-smooth-long-sleeve/2061186-02.html',
        source_type: 'official_product_page',
        source_checked_at: '2026-12-20',
        reviewer: 'APTUM Research Audit',
        verification_status: 'verified_official',
        version: 1,
        conversion_rule: 'half_circumference_flat_approx',
        notes: 'Bust circumference (finished garment) and front length checked against official Cotton On SG page. Bust divided by 2 only for approximate flat-width comparison.',
        data_origin: 'verified_pilot',
      },
      {
        chart_id: 'chart_cottonon_6340278_02',
        brand_id: 'brand_cotton_on_body',
        product_id: 'cottonon-6340278-02',
        category: 'Tops',
        market: 'SG',
        chart_scope: 'product_garment_chart',
        measurement_type: 'finished_garment',
        source_url: liveCottonOnBodyUrl,
        source_type: 'official_product_page',
        source_checked_at: '2026-12-22',
        reviewer: 'APTUM Research Audit',
        verification_status: 'verified_official',
        version: 1,
        conversion_rule: 'half_circumference_flat_approx',
        notes: 'Bust circumference (finished garment) and front length checked against official Cotton On Body SG page. Bust divided by 2 only for approximate flat-width comparison.',
        data_origin: 'verified_pilot',
      },
      ...officialBrandData.charts,
    ],
    measurements: [
      makeMeasurement('m_uq_xs_w', 'chart_uniqlo_489227_000_01', 'XS', 'chest_width', 'flat_lay', 'Body width (flat, armpit-to-armpit)', 48.0),
      makeMeasurement('m_uq_xs_l', 'chart_uniqlo_489227_000_01', 'XS', 'body_length', 'flat_lay', 'Body length', 62.5),
      makeMeasurement('m_uq_xs_s', 'chart_uniqlo_489227_000_01', 'XS', 'shoulder_width', 'flat_lay', 'Shoulder width', 40.0),

      makeMeasurement('m_uq_s_w', 'chart_uniqlo_489227_000_01', 'S', 'chest_width', 'flat_lay', 'Body width (flat, armpit-to-armpit)', 50.0),
      makeMeasurement('m_uq_s_l', 'chart_uniqlo_489227_000_01', 'S', 'body_length', 'flat_lay', 'Body length', 64.5),
      makeMeasurement('m_uq_s_s', 'chart_uniqlo_489227_000_01', 'S', 'shoulder_width', 'flat_lay', 'Shoulder width', 41.0),

      makeMeasurement('m_uq_m_w', 'chart_uniqlo_489227_000_01', 'M', 'chest_width', 'flat_lay', 'Body width (flat, armpit-to-armpit)', 52.0),
      makeMeasurement('m_uq_m_l', 'chart_uniqlo_489227_000_01', 'M', 'body_length', 'flat_lay', 'Body length', 66.5),
      makeMeasurement('m_uq_m_s', 'chart_uniqlo_489227_000_01', 'M', 'shoulder_width', 'flat_lay', 'Shoulder width', 42.0),

      makeMeasurement('m_uq_l_w', 'chart_uniqlo_489227_000_01', 'L', 'chest_width', 'flat_lay', 'Body width (flat, armpit-to-armpit)', 54.0),
      makeMeasurement('m_uq_l_l', 'chart_uniqlo_489227_000_01', 'L', 'body_length', 'flat_lay', 'Body length', 68.5),
      makeMeasurement('m_uq_l_s', 'chart_uniqlo_489227_000_01', 'L', 'shoulder_width', 'flat_lay', 'Shoulder width', 43.0),

      makeMeasurement('m_uq_xl_w', 'chart_uniqlo_489227_000_01', 'XL', 'chest_width', 'flat_lay', 'Body width (flat, armpit-to-armpit)', 57.0),
      makeMeasurement('m_uq_xl_l', 'chart_uniqlo_489227_000_01', 'XL', 'body_length', 'flat_lay', 'Body length', 70.5),
      makeMeasurement('m_uq_xl_s', 'chart_uniqlo_489227_000_01', 'XL', 'shoulder_width', 'flat_lay', 'Shoulder width', 44.5),

      makeMeasurement('m_co1_xs_b', 'chart_cottonon_2061186_02', 'XS', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 76.0),
      makeMeasurement('m_co1_xs_l', 'chart_cottonon_2061186_02', 'XS', 'front_length', 'finished_garment', 'Front length', 55.0),
      makeMeasurement('m_co1_s_b', 'chart_cottonon_2061186_02', 'S', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 81.0),
      makeMeasurement('m_co1_s_l', 'chart_cottonon_2061186_02', 'S', 'front_length', 'finished_garment', 'Front length', 56.0),
      makeMeasurement('m_co1_m_b', 'chart_cottonon_2061186_02', 'M', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 86.0),
      makeMeasurement('m_co1_m_l', 'chart_cottonon_2061186_02', 'M', 'front_length', 'finished_garment', 'Front length', 57.0),
      makeMeasurement('m_co1_l_b', 'chart_cottonon_2061186_02', 'L', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 92.0),
      makeMeasurement('m_co1_l_l', 'chart_cottonon_2061186_02', 'L', 'front_length', 'finished_garment', 'Front length', 58.0),
      makeMeasurement('m_co1_xl_b', 'chart_cottonon_2061186_02', 'XL', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 98.0),
      makeMeasurement('m_co1_xl_l', 'chart_cottonon_2061186_02', 'XL', 'front_length', 'finished_garment', 'Front length', 59.0),

      makeMeasurement('m_co2_xs_b', 'chart_cottonon_6340278_02', 'XS', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 68.0),
      makeMeasurement('m_co2_xs_l', 'chart_cottonon_6340278_02', 'XS', 'front_length', 'finished_garment', 'Front length', 49.0),
      makeMeasurement('m_co2_s_b', 'chart_cottonon_6340278_02', 'S', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 73.0),
      makeMeasurement('m_co2_s_l', 'chart_cottonon_6340278_02', 'S', 'front_length', 'finished_garment', 'Front length', 50.0),
      makeMeasurement('m_co2_m_b', 'chart_cottonon_6340278_02', 'M', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 78.0),
      makeMeasurement('m_co2_m_l', 'chart_cottonon_6340278_02', 'M', 'front_length', 'finished_garment', 'Front length', 51.0),
      makeMeasurement('m_co2_l_b', 'chart_cottonon_6340278_02', 'L', 'bust_circumference', 'finished_garment', 'Bust circumference (finished garment)', 84.0),
      makeMeasurement('m_co2_l_l', 'chart_cottonon_6340278_02', 'L', 'front_length', 'finished_garment', 'Front length', 52.0),
      ...officialBrandData.measurements,
    ],
    data_sources: [
      {
        source_id: 'src_live_verified_pdps_2026_12_22',
        source_url: 'https://www.uniqlo.com/sg/en/',
        source_owner: 'Live Global & Singapore Storefront Product Pages (29 Verified Brands)',
        permission_basis: 'public_reference_link',
        licence_reference:
          '779 live-verified single-item product pages across 29 global and Singapore brands including Uniqlo, H&M, Zara, Cotton On, Nike, Levi’s, Giordano, Love, Bonito, Beyond The Vines, Our Second Nature, Benjamin Barker, The Tinsel Rack, In Good Company, Everlane, Alo Yoga, Stüssy, Fear of God, True Classic, Taylor Stitch, Princess Polly, Oh Polly, Represent, Reigning Champ, PANGAIA, Marine Layer, YoungLA, Outdoor Voices, and Aelfric Eden.',
        collected_at: '2026-12-22T00:00:00Z',
        checked_at: '2026-12-22T00:00:00Z',
        attribution_requirement: 'Link directly to the live single-item retailer product page.',
      },
      {
        source_id: 'src_official_brand_guides_2026_12_22',
        source_url: 'https://aptum.local/official-brand-charts',
        source_owner: 'Official Brand Size Guides (38 Calibrated Brands)',
        permission_basis: 'public_reference_link',
        licence_reference:
          '57 audited official brand body & flat-lay size charts paired with 3 item-level verified pilot garment charts.',
        collected_at: '2026-12-22T00:00:00Z',
        checked_at: '2026-12-22T00:00:00Z',
        attribution_requirement: 'Clearly distinguish official brand body guides from item-specific garment charts.',
      },
    ],
    audit_log: [
      {
        audit_id: 'aud_aptum_live_verified_2026_12_22',
        entity_type: 'import_batch',
        entity_id: 'aptum-global-verified-779',
        action: 'verified',
        reviewer: 'APTUM Live Storefront Audit',
        timestamp: '2026-12-22T16:45:00Z',
        summary: `Verified ${products.length} live single-item global & Singapore product pages across 29 storefronts with official product photography and 60 audited official size charts.`,
      },
      {
        audit_id: 'aud_pilot_2026_12_20',
        entity_type: 'import_batch',
        entity_id: 'verified-size-data.json',
        action: 'verified',
        reviewer: 'APTUM Research Audit',
        timestamp: '2026-12-20T00:00:00Z',
        summary: 'Loaded 3 official verified item-level garment charts (Uniqlo E489227-000/01, Cotton On 2061186-02, Cotton On Body 6338222-58).',
      },
    ],
  };
}

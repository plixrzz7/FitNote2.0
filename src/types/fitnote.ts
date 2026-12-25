export type MarketCode = 'SG' | 'MY' | 'ID' | 'TH' | 'SEA' | 'US' | 'UK' | 'EU' | 'AU' | 'Global';

export type CurrencyCode = 'SGD' | 'USD' | 'GBP' | 'EUR' | 'AUD' | 'CAD' | 'MYR';

export type DisplayCurrencyCode = 'SGD' | 'USD' | 'MYR' | 'AUD';

export type MeasurementType = 'body' | 'finished_garment' | 'flat_lay';

export type MeasurementUnit = 'cm' | 'in';

export type ChartScope =
  | 'brand_body_chart'
  | 'product_garment_chart'
  | 'retailer_chart';

export type VerificationStatus =
  | 'unreviewed'
  | 'extracted'
  | 'needs_review'
  | 'verified_official'
  | 'retailer_supplied'
  | 'licensed'
  | 'stale'
  | 'rejected';

export type PublicSizingStatus =
  | 'verified_official'
  | 'chart_link_only'
  | 'no_chart';

export type DataOrigin =
  | 'verified_pilot'
  | 'research_snapshot'
  | 'synthetic_demo'
  | 'imported'
  | 'manual_entry';

export type FitPreference = 'fitted' | 'regular' | 'relaxed' | 'oversized';

export type ShopperDepartment = 'Women' | 'Men' | 'Unisex';

export interface Brand {
  brand_id: string;
  name: string;
  market: MarketCode;
  website: string;
  sizing_systems: string[];
  notes: string;
}

export interface Retailer {
  retailer_id: string;
  name: string;
  market: MarketCode;
  product_feed_type: 'manual_snapshot' | 'csv_import' | 'json_import' | 'affiliate_feed' | 'api_partner';
  terms_url: string;
  integration_status: 'research_snapshot' | 'pilot_manual' | 'authorised_feed';
}

export interface Product {
  product_id: string;
  retailer_id: string;
  brand_id: string;
  external_product_id: string;
  title: string;
  category: string;
  gender_context?: string;
  description: string;
  product_url: string;
  size_guide_url?: string;
  image_url?: string; // Official store product photograph or uploaded image
  color_images?: Record<string, string>; // Per-color official store photographs keyed by normalized color name
  image_source_note?: string;
  currency: CurrencyCode;
  price: number | null;
  colors?: string[];
  fit_label: string;
  fabric: string;
  stretch_info?: string;
  market: MarketCode;
  status: 'draft' | 'published' | 'archived';
  data_origin: DataOrigin;
  observed_on?: string;
  first_seen_at: string;
  last_seen_at: string;
}

export interface ProductVariant {
  variant_id: string;
  product_id: string;
  retailer_variant_id: string;
  size_label: string; // Preserved verbatim from retailer
  size_system: string;
  size_type: 'regular' | 'petite' | 'tall' | 'plus' | 'unisex';
  colour: string;
  availability: 'in_stock' | 'low_stock' | 'out_of_stock' | 'unverified_snapshot';
  variant_url?: string;
}

export interface SizeChart {
  chart_id: string;
  brand_id: string;
  product_id?: string;
  category: string;
  gender_context?: string;
  applicable_categories?: string[];
  market: MarketCode;
  chart_scope: ChartScope;
  measurement_type: MeasurementType;
  source_url: string;
  source_type: 'official_product_page' | 'official_brand_guide' | 'retailer_feed' | 'synthetic_demo';
  source_checked_at: string;
  reviewer: string;
  verification_status: VerificationStatus;
  version: number;
  conversion_rule?: 'none' | 'half_circumference_flat_approx';
  notes: string;
  data_origin: DataOrigin;
}

export interface Measurement {
  measurement_id: string;
  chart_id: string;
  variant_id?: string;
  size_label: string; // Preserved verbatim
  measurement_name: string; // e.g. 'chest_width', 'bust_circumference', 'body_chest', 'body_waist', 'body_hips'
  measurement_type: MeasurementType;
  measurement_point: string; // e.g. 'Armpit to armpit laid flat', 'Fullest part of chest'
  raw_value: number;
  raw_unit: MeasurementUnit;
  normalized_cm: number;
  tolerance_cm?: number;
  method_notes?: string;
}

export interface DataSource {
  source_id: string;
  source_url: string;
  source_owner: string;
  permission_basis: 'synthetic_demo' | 'public_reference_link' | 'authorised_feed' | 'licensed_partner';
  licence_reference: string;
  collected_at: string;
  checked_at: string;
  attribution_requirement: string;
}

export type FitFeedbackOutcome = 'too_tight' | 'perfect' | 'too_loose';

export interface FitFeedbackEntry {
  feedback_id: string;
  brand_name: string;
  product_title?: string;
  category: string;
  size_label: string;
  outcome: FitFeedbackOutcome;
  recorded_at: string;
}

export type CatalogFitOutcome = 'fits_small' | 'perfect_fit' | 'fits_large' | 'returned';

export interface FitOutcomeLedgerEntry {
  entry_id: string;
  measurement_lock: {
    chest_cm: number | null;
    waist_cm: number | null;
    hips_cm: number | null;
    inseam_cm: number | null;
    height_cm: number | null;
  };
  brand: string;
  sku_id: string;
  category: string;
  size_selected: string;
  fit_outcome: CatalogFitOutcome;
  recorded_at: string;
}

export type ProfileFrameSomatotype =
  | 'lean_slim'
  | 'athletic_taper'
  | 'balanced_average'
  | 'curvy_full'
  | 'broad_muscular';

export interface ProfileStyleAdvice {
  best_top_cuts: string[];
  top_advice: string;
  best_bottom_cuts: string[];
  bottom_advice: string;
}

export interface FitProfile {
  profile_id: string;
  name: string;
  department?: ShopperDepartment;
  chest_cm: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  inseam_cm: number | null;
  height_cm?: number | null;
  shoulder_width_cm?: number | null;
  bicep_cm?: number | null;
  torso_length_cm?: number | null;
  weight_kg?: number | null;
  preference: FitPreference;
  detected_build?: string;
  frame_somatotype?: ProfileFrameSomatotype;
  style_advice?: ProfileStyleAdvice;
  fit_feedback?: FitFeedbackEntry[];
  updated_at: string;
  local_only_consent: boolean;
}

export interface AuditEntry {
  audit_id: string;
  entity_type: 'product' | 'size_chart' | 'import_batch';
  entity_id: string;
  action: 'imported' | 'created' | 'updated' | 'verified' | 'rejected' | 'marked_stale' | 'published' | 'unpublished';
  reviewer: string;
  timestamp: string;
  summary: string;
}

export interface FitNoteDataset {
  schema_version: '3.0.0';
  brands: Brand[];
  retailers: Retailer[];
  products: Product[];
  variants: ProductVariant[];
  size_charts: SizeChart[];
  measurements: Measurement[];
  data_sources: DataSource[];
  audit_log: AuditEntry[];
}

export interface ChartComparisonRow {
  size_label: string;
  primary_measurement_name: string;
  raw_value: number;
  raw_unit: MeasurementUnit;
  normalized_cm: number;
  comparable_flat_cm: number;
  delta_cm: number | null;
  secondary_metrics: Record<string, string>;
}

export interface ComparisonOutcome {
  status: 'matched' | 'abstained' | 'chart_ready_awaiting_input';
  chart_id: string;
  product_id?: string;
  source_url: string;
  source_checked_at: string;
  verification_status: VerificationStatus;
  measurement_type: MeasurementType;
  is_synthetic_demo: boolean;
  approximation_disclosure?: string;
  abstention_reason?: string;
  closest_size?: string;
  closest_delta_cm?: number;
  fit_note?: string;
  limitations: string[];
  rows: ChartComparisonRow[];
}

export interface BodyComparisonRow {
  size_label: string;
  chest_cm: number | null;
  chest_range?: string;
  chest_delta_cm: number | null;
  waist_cm: number | null;
  waist_range?: string;
  waist_delta_cm: number | null;
  hips_cm: number | null;
  hips_range?: string;
  hips_delta_cm: number | null;
  composite_gap_cm: number | null;
}

export interface BodyComparisonOutcome {
  status: 'matched' | 'abstained' | 'awaiting_profile';
  chart_id: string;
  chart_scope: ChartScope;
  source_url: string;
  source_checked_at: string;
  verification_status: VerificationStatus;
  recommended_size?: string;
  primary_axes: ('chest' | 'waist' | 'hips')[];
  fit_summary: string;
  between_sizes_note?: string;
  abstention_reason?: string;
  limitations: string[];
  rows: BodyComparisonRow[];
}

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, RefreshCw, Upload, X } from 'lucide-react';
import {
  BRAND_CUT_OPTIONS,
  evaluateAnyItemFit,
  pickBestChartRow,
  resolveCheckBodyBaseline,
  type BrandCutTag,
  type ChartExtractedRow,
  type CheckItemFitResult,
  type GarmentCategoryTag,
} from '../lib/checkAnyItemEngine';
import { sanitizeRetailerUrl } from '../lib/sizingEngine';
import type { FitPreference, FitProfile, ShopperDepartment } from '../types/fitnote';

interface CheckAnyItemAccordionProps {
  profile: FitProfile | null;
}

type InputTab = 'link' | 'upload';

interface LinkScanApiResult {
  ok?: boolean;
  error?: string;
  brandName?: string;
  productTitle?: string;
  garmentCategory?: GarmentCategoryTag;
  department?: ShopperDepartment;
  garmentCut?: string;
  scaleSource?: 'product_garment_chart' | 'brand_size_guide' | 'visual_or_cut_only';
  measurementType?: 'garment' | 'body' | 'height_weight';
  fitNotes?: string;
  rows?: ChartExtractedRow[];
  sourceUrl?: string;
  cached?: boolean;
}

interface ChartScanApiResult {
  ok?: boolean;
  error?: string;
  isSizeChart?: boolean;
  garmentCategory?: GarmentCategoryTag;
  department?: ShopperDepartment;
  measurementType?: 'garment' | 'body' | 'height_weight';
  rows?: ChartExtractedRow[];
  visualCut?: string;
  visualNotes?: string;
  garmentLabel?: string;
}

interface CheckedItemContext {
  sourceKind: 'link' | 'upload';
  brandName: string | null;
  productTitle: string | null;
  garmentCategory: GarmentCategoryTag;
  department: ShopperDepartment;
  garmentCut: BrandCutTag;
  measurementType: 'garment' | 'body' | 'height_weight';
  sourceUrl: string | null;
  sourceDetail: string;
  fitNotes: string | null;
  hasUploadedImage: boolean;
}

const PREFERENCE_OPTIONS: Array<{ value: FitPreference; label: string }> = [
  { value: 'fitted', label: 'Fitted' },
  { value: 'regular', label: 'Regular' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'oversized', label: 'Oversized' },
];

const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_CATEGORIES = new Set<GarmentCategoryTag>(['top', 'bottom', 'outerwear', 'dress']);
const VALID_DEPARTMENTS = new Set<ShopperDepartment>(['Men', 'Women', 'Unisex']);

async function compressFileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const img = new window.Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const comma = dataUrl.indexOf(',');
          resolve({
            base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
            mimeType: ACCEPTED_MIME_TYPES.has(file.type) ? file.type : 'image/jpeg',
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outUrl = canvas.toDataURL('image/jpeg', 0.84);
        const comma = outUrl.indexOf(',');
        resolve({
          base64: comma >= 0 ? outUrl.slice(comma + 1) : outUrl,
          mimeType: 'image/jpeg',
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function normalizeCutTag(raw: string | undefined): BrandCutTag {
  if (raw && BRAND_CUT_OPTIONS.some((c) => c.value === raw)) {
    return raw as BrandCutTag;
  }
  return 'regular';
}

function normalizeCategory(raw: string | undefined): GarmentCategoryTag {
  if (raw && VALID_CATEGORIES.has(raw as GarmentCategoryTag)) {
    return raw as GarmentCategoryTag;
  }
  return 'top';
}

function normalizeDepartment(raw: string | undefined): ShopperDepartment {
  if (raw && VALID_DEPARTMENTS.has(raw as ShopperDepartment)) {
    return raw as ShopperDepartment;
  }
  return 'Unisex';
}

export const CheckAnyItemAccordion: React.FC<CheckAnyItemAccordionProps> = ({ profile }) => {
  const panelId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<InputTab>('link');

  // Option 1: Paste Product Link (zero manual measurement entry)
  const [productUrlInput, setProductUrlInput] = useState('');

  // Option 2: Session-only uploaded image / size chart (held strictly in browser memory)
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Quick fallback body inputs (shown ONLY when user has no saved APTUM Fit Profile)
  const [quickHeightInput, setQuickHeightInput] = useState('');
  const [quickWeightInput, setQuickWeightInput] = useState('');
  const [quickPreference, setQuickPreference] = useState<FitPreference>('regular');

  // Analysis state (strictly volatile in-memory; never saved to storage)
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzingLabel, setAnalyzingLabel] = useState('Reading product link...');
  const [errorMessage, setErrorMessage] = useState('');
  const [scaleRows, setScaleRows] = useState<ChartExtractedRow[]>([]);
  const [manualSelectedSize, setManualSelectedSize] = useState<string | null>(null);
  const [checkedItem, setCheckedItem] = useState<CheckedItemContext | null>(null);

  const hasSavedProfile = Boolean(
    profile && (profile.chest_cm != null || profile.height_cm != null)
  );

  // Clean up object URL and abort any in-flight request on unmount
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  // Resolve current body baseline live — uses product department ONLY when user has no saved profile
  const baseline = useMemo(
    () =>
      resolveCheckBodyBaseline(profile, {
        heightCm: parseOptionalNumber(quickHeightInput),
        weightKg: parseOptionalNumber(quickWeightInput),
        preference: quickPreference,
        department: checkedItem?.department ?? 'Unisex',
      }),
    [profile, quickHeightInput, quickWeightInput, quickPreference, checkedItem?.department]
  );

  // Whenever the user's body measurements, fit preference, or saved profile change,
  // clear any manual size pill override so APTUM immediately snaps to the new best size.
  const baselineSignature = baseline
    ? `${baseline.source}:${baseline.heightCm}:${baseline.weightKg ?? ''}:${baseline.chestCm}:${baseline.waistCm}:${baseline.hipsCm}:${baseline.preference}:${baseline.department}`
    : 'none';

  useEffect(() => {
    setManualSelectedSize(null);
  }, [baselineSignature]);

  // Purely derived best size & active evaluation — impossible to display stale measurements!
  const recommendedRow = useMemo(() => {
    if (!baseline || !checkedItem || scaleRows.length === 0) return null;
    return pickBestChartRow(
      scaleRows,
      baseline,
      undefined,
      checkedItem.measurementType,
      checkedItem.garmentCut,
      checkedItem.garmentCategory
    );
  }, [baseline, checkedItem, scaleRows]);

  const activeRow = useMemo(() => {
    if (!scaleRows.length) return null;
    if (manualSelectedSize) {
      const found = scaleRows.find((r) => r.sizeLabel === manualSelectedSize);
      if (found) return found;
    }
    return recommendedRow;
  }, [scaleRows, manualSelectedSize, recommendedRow]);

  const selectedSize = activeRow?.sizeLabel ?? null;

  const result: CheckItemFitResult | null = useMemo(() => {
    if (!baseline || !checkedItem) return null;
    if (activeRow) {
      const mType = checkedItem.measurementType;
      return evaluateAnyItemFit(baseline, {
        chestCm: activeRow.chestCm,
        chestMode:
          mType === 'body'
            ? 'full'
            : activeRow.chestIsFlat === true
              ? 'pit_to_pit'
              : activeRow.chestIsFlat === false
                ? 'full'
                : 'auto',
        waistCm: activeRow.waistCm,
        waistIsFlat: mType === 'body' ? false : activeRow.waistIsFlat,
        hipsCm: activeRow.hipsCm,
        hipsIsFlat: mType === 'body' ? false : activeRow.hipsIsFlat,
        lengthCm: activeRow.lengthCm,
        shoulderCm: activeRow.shoulderCm,
        inseamCm: activeRow.inseamCm,
        heightMinCm: activeRow.heightMinCm,
        heightMaxCm: activeRow.heightMaxCm,
        weightMinKg: activeRow.weightMinKg,
        weightMaxKg: activeRow.weightMaxKg,
        taggedSize: activeRow.sizeLabel,
        brandCut: checkedItem.garmentCut,
        garmentCategory: checkedItem.garmentCategory,
        measurementSource: 'chart_ocr',
        measurementType: mType,
        hasUploadedImage: checkedItem.hasUploadedImage,
        visualNotes: checkedItem.fitNotes || undefined,
      });
    }
    return evaluateAnyItemFit(baseline, {
      brandCut: checkedItem.garmentCut,
      garmentCategory: checkedItem.garmentCategory,
      measurementSource: 'none',
      hasUploadedImage: checkedItem.hasUploadedImage,
      visualNotes: checkedItem.fitNotes || undefined,
    });
  }, [baseline, checkedItem, activeRow]);

  const safeExternalUrl = useMemo(
    () => (checkedItem?.sourceUrl ? sanitizeRetailerUrl(checkedItem.sourceUrl) : null),
    [checkedItem?.sourceUrl]
  );

  const clearAnalysisResult = () => {
    setScaleRows([]);
    setManualSelectedSize(null);
    setCheckedItem(null);
    setErrorMessage('');
  };

  const handleSelectFile = (file: File | null | undefined) => {
    setErrorMessage('');
    if (!file) return;
    if (!ACCEPTED_MIME_TYPES.has(file.type)) {
      setErrorMessage('Please upload a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMessage('Please keep uploaded images under 10 MB.');
      return;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    abortControllerRef.current?.abort();
    requestIdRef.current += 1;
    setIsAnalyzing(false);
    setUploadedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    clearAnalysisResult();
  };

  const handleClearImage = () => {
    abortControllerRef.current?.abort();
    requestIdRef.current += 1;
    setIsAnalyzing(false);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setUploadedFile(null);
    setPreviewUrl(null);
    clearAnalysisResult();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAnalyzeLink = async (forceRefresh = false) => {
    if (!baseline) {
      setErrorMessage(
        'Enter your Height (cm) and Weight (kg) above to compare against your build.'
      );
      return;
    }

    const trimmedUrl = productUrlInput.trim();
    if (!trimmedUrl) {
      setErrorMessage('Paste any online clothing product link to translate its sizing.');
      return;
    }

    // Re-checking the same link or clicking Refresh ALWAYS bypasses server cache
    const shouldRefresh =
      forceRefresh ||
      Boolean(
        checkedItem?.sourceUrl &&
          checkedItem.sourceUrl.trim().toLowerCase() === trimmedUrl.toLowerCase()
      );

    abortControllerRef.current?.abort();
    const currentReqId = ++requestIdRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Immediately clear any prior product's rows/verdict so stale data never lingers
    setErrorMessage('');
    setScaleRows([]);
    setManualSelectedSize(null);
    setCheckedItem(null);
    setIsAnalyzing(true);
    setAnalyzingLabel(
      shouldRefresh
        ? 'Refreshing live size scale...'
        : 'Opening link & reading size scale...'
    );

    const timeoutId = window.setTimeout(() => controller.abort(), 35000);

    try {
      const response = await fetch('/api/check-item-link', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmedUrl, refresh: shouldRefresh }),
        signal: controller.signal,
      });

      if (currentReqId !== requestIdRef.current) return;

      const data = (await response.json().catch(() => ({}))) as LinkScanApiResult;
      if (currentReqId !== requestIdRef.current) return;

      if (!response.ok || !data.ok) {
        setErrorMessage(
          data.error ||
            'Could not read that product link right now. Try uploading a photo or size chart screenshot instead.'
        );
        return;
      }

      const detectedCut = normalizeCutTag(data.garmentCut);
      const detectedCategory = normalizeCategory(data.garmentCategory);
      const detectedDepartment = normalizeDepartment(data.department);
      const mType: 'garment' | 'body' | 'height_weight' =
        data.measurementType === 'height_weight'
          ? 'height_weight'
          : data.measurementType === 'body'
            ? 'body'
            : 'garment';
      const rows = Array.isArray(data.rows) ? data.rows : [];

      const sourceDetail =
        rows.length > 0 && data.scaleSource === 'product_garment_chart'
          ? `Read ${rows.length} sizes directly from the store's product chart`
          : rows.length > 0 && mType === 'height_weight'
            ? `Read ${rows.length} sizes from ${data.brandName || 'the store'}'s height × weight chart`
            : rows.length > 0
              ? `Translated ${rows.length} sizes from ${data.brandName || 'the brand'}'s size scale`
              : 'No numeric size chart found on that page — visual cut estimate only';

      setScaleRows(rows);
      setManualSelectedSize(null);
      setCheckedItem({
        sourceKind: 'link',
        brandName: data.brandName?.trim() || null,
        productTitle: data.productTitle?.trim() || null,
        garmentCategory: detectedCategory,
        department: detectedDepartment,
        garmentCut: detectedCut,
        measurementType: mType,
        sourceUrl: data.sourceUrl || trimmedUrl,
        sourceDetail,
        fitNotes: data.fitNotes?.trim() || null,
        hasUploadedImage: false,
      });
    } catch (err) {
      if (currentReqId !== requestIdRef.current) return;
      const isAbort = err instanceof Error && err.name === 'AbortError';
      setErrorMessage(
        isAbort
          ? 'That store page took too long to respond. Try again or upload a screenshot of the item or size chart.'
          : 'Could not reach the link reader right now. Try uploading a photo or size chart screenshot instead.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (currentReqId === requestIdRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleAnalyzeUpload = async () => {
    if (!baseline) {
      setErrorMessage(
        'Enter your Height (cm) and Weight (kg) above to compare against your build.'
      );
      return;
    }
    if (!uploadedFile) {
      setErrorMessage('Upload a clothing photo or size chart screenshot first.');
      return;
    }

    abortControllerRef.current?.abort();
    const currentReqId = ++requestIdRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Immediately clear prior results so stale data never lingers
    setErrorMessage('');
    setScaleRows([]);
    setManualSelectedSize(null);
    setCheckedItem(null);
    setIsAnalyzing(true);
    setAnalyzingLabel('Reading photo & size chart...');

    const timeoutId = window.setTimeout(() => controller.abort(), 16000);

    try {
      const { base64, mimeType } = await compressFileToBase64(uploadedFile);
      if (currentReqId !== requestIdRef.current) return;

      let chartData: ChartScanApiResult | null = null;
      try {
        const response = await fetch('/api/check-item-chart', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: base64, mimeType }),
          signal: controller.signal,
        });
        if (response.ok) {
          chartData = (await response.json()) as ChartScanApiResult;
        }
      } catch {
        chartData = null;
      }

      if (currentReqId !== requestIdRef.current) return;

      const detectedCut = normalizeCutTag(chartData?.visualCut);
      const detectedCategory = normalizeCategory(chartData?.garmentCategory);
      const detectedDepartment = normalizeDepartment(chartData?.department);
      const mType: 'garment' | 'body' | 'height_weight' =
        chartData?.measurementType === 'height_weight'
          ? 'height_weight'
          : chartData?.measurementType === 'body'
            ? 'body'
            : 'garment';

      if (chartData?.isSizeChart && Array.isArray(chartData.rows) && chartData.rows.length > 0) {
        setScaleRows(chartData.rows);
        setManualSelectedSize(null);
        setCheckedItem({
          sourceKind: 'upload',
          brandName: null,
          productTitle: chartData.garmentLabel?.trim() || 'Uploaded Size Chart',
          garmentCategory: detectedCategory,
          department: detectedDepartment,
          garmentCut: detectedCut,
          measurementType: mType,
          sourceUrl: null,
          sourceDetail: `Read ${chartData.rows.length} size${chartData.rows.length === 1 ? '' : 's'} from your chart screenshot`,
          fitNotes: chartData.visualNotes?.trim() || null,
          hasUploadedImage: true,
        });
        return;
      }

      // Standalone garment photo -> honest Estimated Visual Check
      setScaleRows([]);
      setManualSelectedSize(null);
      setCheckedItem({
        sourceKind: 'upload',
        brandName: null,
        productTitle: chartData?.garmentLabel?.trim() || 'Uploaded Clothing Photo',
        garmentCategory: detectedCategory,
        department: detectedDepartment,
        garmentCut: detectedCut,
        measurementType: 'garment',
        sourceUrl: null,
        sourceDetail: 'Visual silhouette check from photo (no numeric chart attached)',
        fitNotes: chartData?.visualNotes?.trim() || null,
        hasUploadedImage: true,
      });
    } finally {
      window.clearTimeout(timeoutId);
      if (currentReqId === requestIdRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  const handleAnalyze = () => {
    if (activeTab === 'link') {
      void handleAnalyzeLink(false);
    } else {
      void handleAnalyzeUpload();
    }
  };

  const handleRefreshCurrent = () => {
    if (isAnalyzing) return;
    if (checkedItem?.sourceKind === 'upload' || activeTab === 'upload') {
      void handleAnalyzeUpload();
    } else {
      void handleAnalyzeLink(true);
    }
  };

  const handleResetAndClose = () => {
    abortControllerRef.current?.abort();
    requestIdRef.current += 1;
    setIsAnalyzing(false);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setProductUrlInput('');
    setUploadedFile(null);
    setPreviewUrl(null);
    setIsDragging(false);
    setQuickHeightInput('');
    setQuickWeightInput('');
    setQuickPreference('regular');
    clearAnalysisResult();
    setActiveTab('link');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setIsOpen(false);
  };

  return (
    <div className="mt-4 w-full max-w-3xl">
      {/* Minimal Accordion Trigger Button (Collapsed by Default) */}
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60a5fa]/60 ${
          isOpen
            ? 'border-[#343442] bg-[#121217] text-[#ffffff]'
            : 'border-[#23232c] bg-[#0e0e13] text-[#d4d4dc] hover:border-[#3c3c4c] hover:bg-[#121217] hover:text-[#ffffff]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[13.5px] font-medium tracking-[-0.01em]">
            Check Any Item (Beta)
          </span>
          <span className="hidden text-xs text-[#7e7e8c] sm:inline">
            · Paste any product link or drop a photo to translate its size
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-[#8b8b9b] transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-[#d4d4dc]' : ''
          }`}
        />
      </button>

      {/* Collapsible Panel */}
      {isOpen && (
        <div
          id={panelId}
          className="mt-2.5 rounded-xl border border-[#23232c] bg-[#101015] p-4 sm:p-5"
        >
          {/* Active Profile Reference OR Quick Inline Body Prompt */}
          {hasSavedProfile && baseline ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1d26] pb-3.5 text-xs text-[#a1a1aa]">
              <span>
                Translating for{' '}
                <span className="font-medium text-[#f5f5f7]">{baseline.label}</span>
              </span>
              <span className="font-mono tabular-nums text-[#8b8b9b]">
                {Math.round(baseline.heightCm)} cm · {baseline.chestCm} cm chest ·{' '}
                {baseline.waistCm} cm waist ·{' '}
                <span className="capitalize">{baseline.preference}</span>
              </span>
            </div>
          ) : (
            <div className="border-b border-[#1d1d26] pb-4">
              <p className="text-xs font-medium text-[#d4d4dc]">
                No Fit Profile saved yet — enter quick height &amp; weight to translate sizing
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label
                    htmlFor={`${panelId}-height`}
                    className="block text-[11px] text-[#8b8b9b]"
                  >
                    Height (cm)
                  </label>
                  <input
                    id={`${panelId}-height`}
                    type="number"
                    inputMode="decimal"
                    min={135}
                    max={225}
                    placeholder="175"
                    value={quickHeightInput}
                    onChange={(e) => {
                      setQuickHeightInput(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    className="mt-1 w-full rounded-lg border border-[#272732] bg-[#0b0b0f] px-3 py-2 font-mono text-xs text-[#f5f5f7] tabular-nums placeholder:text-[#555564] focus:border-[#60a5fa] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${panelId}-weight`}
                    className="block text-[11px] text-[#8b8b9b]"
                  >
                    Weight (kg)
                  </label>
                  <input
                    id={`${panelId}-weight`}
                    type="number"
                    inputMode="decimal"
                    min={35}
                    max={220}
                    placeholder="70"
                    value={quickWeightInput}
                    onChange={(e) => {
                      setQuickWeightInput(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    className="mt-1 w-full rounded-lg border border-[#272732] bg-[#0b0b0f] px-3 py-2 font-mono text-xs text-[#f5f5f7] tabular-nums placeholder:text-[#555564] focus:border-[#60a5fa] focus:outline-none"
                  />
                </div>
                <div className="col-span-2">
                  <span className="block text-[11px] text-[#8b8b9b]">Preferred Fit</span>
                  <div className="mt-1 grid grid-cols-4 gap-1 rounded-lg border border-[#23232c] bg-[#0b0b0f] p-1">
                    {PREFERENCE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setQuickPreference(opt.value)}
                        className={`rounded-md px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                          quickPreference === opt.value
                            ? 'bg-[#1f2433] text-[#ffffff]'
                            : 'text-[#8b8b9b] hover:text-[#d4d4dc]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2 Zero-Friction Input Tabs: Product Link OR Photo / Size Chart */}
          <div
            role="tablist"
            aria-label="Choose how to check an item"
            className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#23232c] bg-[#0b0b0f] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'link'}
              onClick={() => {
                if (activeTab !== 'link') {
                  abortControllerRef.current?.abort();
                  requestIdRef.current += 1;
                  setIsAnalyzing(false);
                  setActiveTab('link');
                  clearAnalysisResult();
                }
              }}
              className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === 'link'
                  ? 'bg-[#1a1a22] text-[#ffffff]'
                  : 'text-[#8b8b9b] hover:text-[#d4d4dc]'
              }`}
            >
              Paste Product Link
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'upload'}
              onClick={() => {
                if (activeTab !== 'upload') {
                  abortControllerRef.current?.abort();
                  requestIdRef.current += 1;
                  setIsAnalyzing(false);
                  setActiveTab('upload');
                  clearAnalysisResult();
                }
              }}
              className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                activeTab === 'upload'
                  ? 'bg-[#1a1a22] text-[#ffffff]'
                  : 'text-[#8b8b9b] hover:text-[#d4d4dc]'
              }`}
            >
              Upload Photo / Size Chart
            </button>
          </div>

          {/* Tab 1: Paste Product Link */}
          {activeTab === 'link' && (
            <form
              className="mt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleAnalyzeLink(false);
              }}
            >
              <label
                htmlFor={`${panelId}-url`}
                className="block text-[11.5px] font-medium text-[#d4d4dc]"
              >
                Online store product URL
              </label>
              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id={`${panelId}-url`}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://www.uniqlo.com/... or any clothing product link"
                  value={productUrlInput}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setProductUrlInput(nextVal);
                    if (errorMessage) setErrorMessage('');
                    // Clear stale results immediately when user edits to a different link
                    if (
                      checkedItem?.sourceKind === 'link' &&
                      nextVal.trim().toLowerCase() !== (checkedItem.sourceUrl || '').trim().toLowerCase()
                    ) {
                      setScaleRows([]);
                      setManualSelectedSize(null);
                      setCheckedItem(null);
                    }
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-[#272732] bg-[#0b0b0f] px-3.5 py-2.5 text-xs text-[#f5f5f7] placeholder:text-[#555564] focus:border-[#60a5fa] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="inline-flex shrink-0 items-center justify-center rounded-lg bg-[#ffffff] px-4 py-2.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e8effc] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isAnalyzing ? analyzingLabel : 'Analyze Fit'}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[#7e7e8c]">
                  We open the link, read the store&apos;s own size scale, and translate it to your fit profile automatically.
                </p>
                {!result && (
                  <button
                    type="button"
                    onClick={handleResetAndClose}
                    className="shrink-0 text-[11px] font-medium text-[#8b8b9b] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff]"
                  >
                    Reset &amp; close
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Tab 2: Upload Photo / Size Chart */}
          {activeTab === 'upload' && (
            <div className="mt-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Upload clothing photo or size chart screenshot"
                onChange={(e) => handleSelectFile(e.target.files?.[0])}
                className="sr-only"
              />

              {!previewUrl ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    handleSelectFile(e.dataTransfer.files?.[0]);
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-7 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60a5fa]/60 ${
                    isDragging
                      ? 'border-[#60a5fa] bg-[#141a26]'
                      : 'border-[#2c2c38] bg-[#0b0b0f] hover:border-[#444456] hover:bg-[#0e0e14]'
                  }`}
                >
                  <Upload className="h-4 w-4 text-[#8b8b9b]" aria-hidden="true" />
                  <p className="mt-2.5 text-xs font-medium text-[#e4e4ec]">
                    Drop a product photo or size chart screenshot, or tap to upload
                  </p>
                  <p className="mt-1 text-[11px] text-[#7e7e8c]">
                    JPG, PNG, or WebP · Stays in browser memory only (never stored)
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3.5 rounded-lg border border-[#272732] bg-[#0b0b0f] p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={previewUrl}
                      alt="Uploaded item preview"
                      className="h-14 w-14 shrink-0 rounded-md border border-[#23232c] bg-[#16161d] object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#f5f5f7]">
                        {uploadedFile?.name || 'Uploaded image'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#7e7e8c]">
                        Session memory only · Size charts &amp; cuts are read automatically
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearImage}
                    aria-label="Remove uploaded image"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#272732] text-[#a1a1aa] transition-colors hover:border-[#444456] hover:text-[#ffffff]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={handleAnalyze}
                  className="inline-flex items-center justify-center rounded-lg bg-[#ffffff] px-4 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e8effc] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isAnalyzing ? analyzingLabel : 'Analyze Fit'}
                </button>
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="rounded-lg border border-[#272732] bg-transparent px-3.5 py-2 text-xs font-medium text-[#a1a1aa] transition-colors hover:border-[#3c3c4c] hover:text-[#ffffff]"
                >
                  Reset &amp; Close
                </button>
              </div>
            </div>
          )}

          {/* Error feedback */}
          {errorMessage && (
            <p role="alert" className="mt-3 text-xs text-[#f87171]">
              {errorMessage}
            </p>
          )}

          {/* Crisp Structured Result Card (100% live-derived from current baseline) */}
          {result && checkedItem && (
            <div aria-live="polite" className="mt-5 border-t border-[#23232c] pt-4">
              {/* Detected Product + Translated Size Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1c1c25] pb-3.5">
                <div className="min-w-0">
                  {checkedItem.brandName && (
                    <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#8b8b9b]">
                      {checkedItem.brandName}
                    </p>
                  )}
                  <p className="mt-0.5 text-sm font-semibold text-[#ffffff]">
                    {checkedItem.productTitle || 'Checked Item'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8b8b9b]">
                    <span>{checkedItem.sourceDetail}</span>
                    {safeExternalUrl && (
                      <a
                        href={safeExternalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#93c5fd] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff]"
                      >
                        Open store page
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isAnalyzing}
                      onClick={handleRefreshCurrent}
                      className="inline-flex items-center gap-1 text-[#a1a1aa] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff] disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Refresh
                    </button>
                  </div>
                </div>

                {recommendedRow?.sizeLabel && (
                  <div className="shrink-0 text-left sm:text-right">
                    <span className="block text-[10.5px] uppercase tracking-[0.06em] text-[#8b8b9b]">
                      Your APTUM size
                    </span>
                    <span className="mt-0.5 block font-mono text-lg font-semibold leading-none text-[#ffffff] tabular-nums">
                      {recommendedRow.sizeLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Accuracy Mode Line + Interactive Store Size Scale Switcher */}
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <p
                  className={`text-xs font-semibold tracking-[0.01em] ${
                    result.accuracyMode === 'high_measured'
                      ? 'text-[#34d399]'
                      : 'text-[#fbbf24]'
                  }`}
                >
                  {result.accuracyLabel}
                </p>

                {scaleRows.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="mr-1 text-[11px] text-[#7e7e8c]">Compare size:</span>
                    {scaleRows.map((row) => (
                      <button
                        key={row.sizeLabel}
                        type="button"
                        onClick={() => setManualSelectedSize(row.sizeLabel)}
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
                          selectedSize === row.sizeLabel
                            ? 'border-[#60a5fa]/70 bg-[#172133] text-[#ffffff]'
                            : 'border-[#272732] bg-[#0b0b0f] text-[#9a9aa8] hover:text-[#ffffff]'
                        }`}
                      >
                        {row.sizeLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {result.accuracyCaveat && (
                <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1aa]">
                  {result.accuracyCaveat}
                </p>
              )}

              {/* Blunt 1-Line Fit Verdict */}
              <p className="mt-3 font-display text-[16.5px] font-semibold leading-snug tracking-[-0.015em] text-[#ffffff]">
                {result.verdict}
              </p>

              {/* 4 Compact Hairline Breakdown Rows */}
              <dl className="mt-4 divide-y divide-[#1c1c25] border-t border-[#1c1c25]">
                {result.breakdown.map((row) => (
                  <div
                    key={row.label}
                    className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-12 sm:gap-3"
                  >
                    <dt className="text-xs font-medium text-[#a1a1aa] sm:col-span-4">
                      {row.label}
                    </dt>
                    <dd className="sm:col-span-8">
                      <div className="font-mono text-xs font-medium text-[#f5f5f7] tabular-nums">
                        {row.metric}
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#8b8b9b]">
                        {row.note}
                      </p>
                    </dd>
                  </div>
                ))}
              </dl>

              {/* Footer Reset / Close Control */}
              <div className="mt-3 flex justify-end border-t border-[#1c1c25] pt-3">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="text-xs font-medium text-[#a1a1aa] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff]"
                >
                  Reset &amp; close
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Download,
  ExternalLink,
  FileSpreadsheet,
  History,
  Images,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { resolveCleanedImageUrl } from '../lib/cleanedImageOverrides';
import { compressImageFileToDataUrl } from '../lib/imageUpload';
import {
  SYNTHETIC_DEMO_CSV_SAMPLE,
  commitStagedImportToDataset,
  parseAndValidateImport,
  type ImportPreviewReport,
} from '../lib/importer';
import {
  cleanFabricText,
  convertToCm,
  formatMeasurementType,
  formatProductPrice,
  formatVerificationLabel,
  getPublicSizingStatus,
  sanitizeRetailerUrl,
} from '../lib/sizingEngine';
import { getStudioLookbookImage } from '../lib/studioLookbook';
import type {
  FitNoteDataset,
  Measurement,
  MeasurementType,
  MeasurementUnit,
  Product,
  SizeChart,
  VerificationStatus,
} from '../types/fitnote';

interface AdminReviewViewProps {
  dataset: FitNoteDataset;
  initialPhotoProductId?: string | null;
  onClearInitialPhotoTarget?: () => void;
  onUpdateDataset: (next: FitNoteDataset, toastMessage: string) => void;
  onExportCanonical: () => void;
  onResetDemo: () => void;
}

type AdminTab = 'queue' | 'import' | 'manual' | 'audit';

interface EditableRow {
  size_label: string;
  measurement_name: string;
  raw_value: string;
  raw_unit: MeasurementUnit;
}

export const AdminReviewView: React.FC<AdminReviewViewProps> = ({
  dataset,
  initialPhotoProductId,
  onClearInitialPhotoTarget,
  onUpdateDataset,
  onExportCanonical,
  onResetDemo,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('queue');
  const [reviewerName, setReviewerName] = useState('Founder Reviewer');

  // Queue filters
  const [queueFilter, setQueueFilter] = useState<
    'all' | 'draft' | 'published' | 'verified' | 'no_chart' | 'studio_preview'
  >('all');
  const [queueSearch, setQueueSearch] = useState('');

  // Import state
  const [importReport, setImportReport] = useState<ImportPreviewReport | null>(null);
  const [importIsSynthetic, setImportIsSynthetic] = useState(false);

  // Chart verification editor state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [chartType, setChartType] = useState<MeasurementType>('flat_lay');
  const [chartConversion, setChartConversion] = useState<'none' | 'half_circumference_flat_approx'>('none');
  const [chartStatus, setChartStatus] = useState<VerificationStatus>('needs_review');
  const [chartSourceUrl, setChartSourceUrl] = useState('');
  const [chartNotes, setChartNotes] = useState('');
  const [chartRows, setChartRows] = useState<EditableRow[]>([]);

  // Per-item photo manager state
  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [photoNoteInput, setPhotoNoteInput] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Bulk photo auto-match state
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<string>('');

  // Manual product entry state
  const [manualBrand, setManualBrand] = useState('Uniqlo');
  const [manualExternalId, setManualExternalId] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualCategory, setManualCategory] = useState('Tops');
  const [manualPrice, setManualPrice] = useState('');
  const [manualFit, setManualFit] = useState('Regular');
  const [manualFabric, setManualFabric] = useState('');
  const [manualSizes, setManualSizes] = useState('XS, S, M, L, XL');
  const [manualUrl, setManualUrl] = useState('');
  const [manualGuideUrl, setManualGuideUrl] = useState('');
  const [manualError, setManualError] = useState('');

  const brandById = useMemo(
    () => new Map(dataset.brands.map((b) => [b.brand_id, b.name])),
    [dataset.brands]
  );

  // Open target product's Photo Manager when navigated directly from a product drawer
  useEffect(() => {
    if (!initialPhotoProductId) return;
    const target = dataset.products.find((p) => p.product_id === initialPhotoProductId);
    if (target) {
      setActiveTab('queue');
      setEditingProduct(null);
      setPhotoProduct(target);
      setPhotoUrlInput(target.image_url?.startsWith('http') ? target.image_url : '');
      setPhotoNoteInput(target.image_source_note ?? '');
      setPhotoError('');
    }
    onClearInitialPhotoTarget?.();
  }, [initialPhotoProductId, dataset.products, onClearInitialPhotoTarget]);

  const stats = useMemo(() => {
    let verified = 0;
    let linkOnly = 0;
    let noChart = 0;
    let drafts = 0;
    let exactPhotos = 0;
    for (const p of dataset.products) {
      if (p.status === 'draft') drafts++;
      if (p.image_url) exactPhotos++;
      const s = getPublicSizingStatus(p, dataset.size_charts, dataset.measurements);
      if (s === 'verified_official') verified++;
      else if (s === 'chart_link_only') linkOnly++;
      else noChart++;
    }
    return {
      total: dataset.products.length,
      verified,
      linkOnly,
      noChart,
      drafts,
      exactPhotos,
    };
  }, [dataset]);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return dataset.products.filter((p) => {
      const brand = brandById.get(p.brand_id) ?? '';
      const sizing = getPublicSizingStatus(p, dataset.size_charts, dataset.measurements);
      if (queueFilter === 'draft' && p.status !== 'draft') return false;
      if (queueFilter === 'published' && p.status !== 'published') return false;
      if (queueFilter === 'verified' && sizing !== 'verified_official') return false;
      if (queueFilter === 'no_chart' && sizing !== 'no_chart') return false;
      if (queueFilter === 'studio_preview' && Boolean(p.image_url)) return false;
      if (q) {
        const hay = `${p.title} ${brand} ${p.external_product_id} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset, brandById, queueFilter, queueSearch]);

  const updateProductImage = (product: Product, nextImageUrl: string | undefined, sourceNote: string) => {
    const now = new Date().toISOString();
    const nextProducts = dataset.products.map((p) =>
      p.product_id === product.product_id
        ? {
            ...p,
            image_url: nextImageUrl,
            image_source_note: nextImageUrl ? sourceNote : undefined,
            last_seen_at: now,
          }
        : p
    );
    const audit = {
      audit_id: `aud_${Date.now().toString(36)}`,
      entity_type: 'product' as const,
      entity_id: product.product_id,
      action: 'updated' as const,
      reviewer: reviewerName.trim() || 'Local Reviewer',
      timestamp: now,
      summary: nextImageUrl
        ? `Attached exact photo to "${product.title}" (${sourceNote || 'operator upload'}).`
        : `Reverted "${product.title}" back to studio category preview.`,
    };
    onUpdateDataset(
      { ...dataset, products: nextProducts, audit_log: [audit, ...dataset.audit_log] },
      nextImageUrl
        ? `Exact photo saved for "${product.title}".`
        : `Reverted "${product.title}" to studio preview.`
    );
    setPhotoProduct(null);
  };

  const processSingleImageFile = async (file: File, targetProduct: Product, sourceLabel?: string) => {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateProductImage(
        targetProduct,
        dataUrl,
        photoNoteInput.trim() || sourceLabel || `Uploaded file (${file.name})`
      );
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to process image file.');
    } finally {
      setPhotoBusy(false);
    }
  };

  // Support instant Ctrl+V / Cmd+V clipboard screenshot paste whenever Photo Manager is open
  useEffect(() => {
    if (!photoProduct) return;
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void processSingleImageFile(blob, photoProduct, 'Pasted from clipboard');
          }
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  });

  const handleBulkPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBulkBusy(true);
    setBulkSummary('');
    try {
      const updates = new Map<string, { dataUrl: string; fileName: string }>();
      let unmatched = 0;

      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue;
        const baseName = file.name.replace(/\.[^.]+$/, '').toLowerCase().trim();
        const match = dataset.products.find((p) => {
          const pid = p.product_id.toLowerCase();
          const ext = p.external_product_id.toLowerCase().replace(/[^a-z0-9]/g, '');
          const cleanBase = baseName.replace(/[^a-z0-9]/g, '');
          return (
            baseName === pid ||
            baseName.includes(pid) ||
            (ext.length >= 4 && cleanBase.includes(ext))
          );
        });
        if (match) {
          const dataUrl = await compressImageFileToDataUrl(file);
          updates.set(match.product_id, { dataUrl, fileName: file.name });
        } else {
          unmatched++;
        }
      }

      if (updates.size > 0) {
        const now = new Date().toISOString();
        const nextProducts = dataset.products.map((p) => {
          const hit = updates.get(p.product_id);
          return hit
            ? {
                ...p,
                image_url: hit.dataUrl,
                image_source_note: `Bulk photo match (${hit.fileName})`,
                last_seen_at: now,
              }
            : p;
        });
        const audit = {
          audit_id: `aud_${Date.now().toString(36)}`,
          entity_type: 'import_batch' as const,
          entity_id: 'bulk_photos',
          action: 'updated' as const,
          reviewer: reviewerName.trim() || 'Local Reviewer',
          timestamp: now,
          summary: `Bulk-matched ${updates.size} product photo(s) by SKU/ID (${unmatched} unmatched).`,
        };
        onUpdateDataset(
          { ...dataset, products: nextProducts, audit_log: [audit, ...dataset.audit_log] },
          `Attached ${updates.size} exact product photo${updates.size === 1 ? '' : 's'}.`
        );
        setBulkSummary(
          `Matched ${updates.size} photo${updates.size === 1 ? '' : 's'} by product ID/SKU${
            unmatched > 0 ? ` · ${unmatched} filename(s) did not match a SKU` : ''
          }.`
        );
      } else {
        setBulkSummary(
          'No filenames matched a product ID or SKU. Name files like "482788.jpg" or "uq-475344.png", or attach individually via Add photo.'
        );
      }
    } finally {
      setBulkBusy(false);
      e.target.value = '';
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const existingIds = new Set(dataset.products.map((p) => p.external_product_id));
      const report = parseAndValidateImport(file.name, text, existingIds);
      setImportReport(report);
      setImportIsSynthetic(false);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleLoadSyntheticSample = () => {
    const existingIds = new Set(dataset.products.map((p) => p.external_product_id));
    const report = parseAndValidateImport(
      'synthetic-demo-import.csv',
      SYNTHETIC_DEMO_CSV_SAMPLE,
      existingIds
    );
    setImportReport(report);
    setImportIsSynthetic(true);
  };

  const handleCommitImport = () => {
    if (!importReport) return;
    const { nextDataset, importedCount } = commitStagedImportToDataset(
      dataset,
      importReport,
      reviewerName.trim() || 'Local Reviewer',
      importIsSynthetic
    );
    if (importedCount > 0) {
      onUpdateDataset(
        nextDataset,
        `Imported ${importedCount} draft item(s) into Review Queue.`
      );
      setImportReport(null);
      setActiveTab('queue');
      setQueueFilter('draft');
    }
  };

  const togglePublish = (product: Product) => {
    const nextStatus: Product['status'] = product.status === 'published' ? 'draft' : 'published';
    const now = new Date().toISOString();
    const nextProducts = dataset.products.map((p) =>
      p.product_id === product.product_id ? { ...p, status: nextStatus, last_seen_at: now } : p
    );
    const audit = {
      audit_id: `aud_${Date.now().toString(36)}`,
      entity_type: 'product' as const,
      entity_id: product.product_id,
      action: nextStatus === 'published' ? ('published' as const) : ('unpublished' as const),
      reviewer: reviewerName.trim() || 'Local Reviewer',
      timestamp: now,
      summary: `${nextStatus === 'published' ? 'Published' : 'Unpublished'} "${product.title}" (${product.external_product_id}).`,
    };
    onUpdateDataset(
      { ...dataset, products: nextProducts, audit_log: [audit, ...dataset.audit_log] },
      nextStatus === 'published'
        ? `"${product.title}" is now live in the catalog.`
        : `"${product.title}" moved back to Draft.`
    );
  };

  const handlePublishAllDrafts = () => {
    const draftCount = dataset.products.filter((p) => p.status === 'draft').length;
    if (draftCount === 0) return;
    const now = new Date().toISOString();
    const nextProducts = dataset.products.map((p) =>
      p.status === 'draft' ? { ...p, status: 'published' as const, last_seen_at: now } : p
    );
    const audit = {
      audit_id: `aud_${Date.now().toString(36)}`,
      entity_type: 'import_batch' as const,
      entity_id: 'bulk_publish',
      action: 'published' as const,
      reviewer: reviewerName.trim() || 'Local Reviewer',
      timestamp: now,
      summary: `Bulk-published ${draftCount} draft product(s) to the catalog.`,
    };
    onUpdateDataset(
      { ...dataset, products: nextProducts, audit_log: [audit, ...dataset.audit_log] },
      `Published ${draftCount} draft product(s) to the catalog.`
    );
  };

  const openPhotoManager = (product: Product) => {
    setEditingProduct(null);
    setPhotoProduct(product);
    setPhotoUrlInput(product.image_url?.startsWith('http') ? product.image_url : '');
    setPhotoNoteInput(product.image_source_note ?? '');
    setPhotoError('');
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const handlePhotoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoProduct) return;
    await processSingleImageFile(file, photoProduct);
    e.target.value = '';
  };

  const handlePhotoDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (!photoProduct) return;
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      await processSingleImageFile(file, photoProduct, `Dropped file (${file.name})`);
    }
  };

  const handlePhotoUrlSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoProduct) return;
    setPhotoError('');
    const safeImg = sanitizeRetailerUrl(photoUrlInput);
    if (!safeImg) {
      setPhotoError('Please enter a valid https:// or http:// licensed image URL.');
      return;
    }
    updateProductImage(
      photoProduct,
      safeImg,
      photoNoteInput.trim() || 'Licensed image URL'
    );
  };

  const openChartEditor = (product: Product) => {
    setPhotoProduct(null);
    const existingChart = dataset.size_charts.find((c) => c.product_id === product.product_id);
    setEditingProduct(product);
    if (existingChart) {
      setChartType(existingChart.measurement_type);
      setChartConversion(existingChart.conversion_rule ?? 'none');
      setChartStatus(existingChart.verification_status);
      setChartSourceUrl(existingChart.source_url);
      setChartNotes(existingChart.notes);
      const existingRows = dataset.measurements
        .filter((m) => m.chart_id === existingChart.chart_id)
        .map((m) => ({
          size_label: m.size_label,
          measurement_name: m.measurement_name,
          raw_value: String(m.raw_value),
          raw_unit: m.raw_unit,
        }));
      setChartRows(
        existingRows.length > 0
          ? existingRows
          : [
              { size_label: 'S', measurement_name: 'body_width', raw_value: '49', raw_unit: 'cm' },
              { size_label: 'M', measurement_name: 'body_width', raw_value: '52', raw_unit: 'cm' },
              { size_label: 'L', measurement_name: 'body_width', raw_value: '55', raw_unit: 'cm' },
            ]
      );
    } else {
      setChartType('flat_lay');
      setChartConversion('none');
      setChartStatus('needs_review');
      setChartSourceUrl(product.size_guide_url || product.product_url);
      setChartNotes('Checked manually against official retailer page.');
      setChartRows([
        { size_label: 'S', measurement_name: 'body_width', raw_value: '', raw_unit: 'cm' },
        { size_label: 'M', measurement_name: 'body_width', raw_value: '', raw_unit: 'cm' },
        { size_label: 'L', measurement_name: 'body_width', raw_value: '', raw_unit: 'cm' },
      ]);
    }
    window.scrollTo({ top: 180, behavior: 'smooth' });
  };

  const handleSaveChart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    const safeUrl = sanitizeRetailerUrl(chartSourceUrl);
    if (!safeUrl) return;

    const validRows = chartRows.filter(
      (r) => r.size_label.trim() && Number.isFinite(Number.parseFloat(r.raw_value)) && Number.parseFloat(r.raw_value) > 0
    );
    if (validRows.length === 0) return;

    const now = new Date().toISOString();
    const existingChart = dataset.size_charts.find((c) => c.product_id === editingProduct.product_id);
    const chartId = existingChart ? existingChart.chart_id : `chart_${editingProduct.product_id}`;
    const nextVersion = existingChart ? existingChart.version + 1 : 1;

    const updatedChart: SizeChart = {
      chart_id: chartId,
      brand_id: editingProduct.brand_id,
      product_id: editingProduct.product_id,
      category: editingProduct.category,
      market: 'SG',
      chart_scope: chartType === 'body' ? 'brand_body_chart' : 'product_garment_chart',
      measurement_type: chartType,
      source_url: safeUrl,
      source_type: editingProduct.data_origin === 'synthetic_demo' ? 'synthetic_demo' : 'official_product_page',
      source_checked_at: now.slice(0, 10),
      reviewer: reviewerName.trim() || 'Local Reviewer',
      verification_status: chartStatus,
      version: nextVersion,
      conversion_rule: chartType === 'finished_garment' ? chartConversion : 'none',
      notes: chartNotes.trim(),
      data_origin: editingProduct.data_origin === 'synthetic_demo' ? 'synthetic_demo' : 'manual_entry',
    };

    const nextCharts = existingChart
      ? dataset.size_charts.map((c) => (c.chart_id === chartId ? updatedChart : c))
      : [updatedChart, ...dataset.size_charts];

    const otherMeasurements = dataset.measurements.filter((m) => m.chart_id !== chartId);
    const createdMeasurements: Measurement[] = validRows.map((row, idx) => {
      const rawVal = Number.parseFloat(row.raw_value);
      return {
        measurement_id: `m_${chartId}_v${nextVersion}_${idx}`,
        chart_id: chartId,
        size_label: row.size_label.trim(),
        measurement_name: row.measurement_name.trim() || 'body_width',
        measurement_type: chartType,
        measurement_point:
          chartType === 'body'
            ? 'Body circumference'
            : chartType === 'finished_garment'
              ? 'Finished garment circumference'
              : 'Garment laid flat side-to-side',
        raw_value: rawVal,
        raw_unit: row.raw_unit,
        normalized_cm: convertToCm(rawVal, row.raw_unit),
      };
    });

    const action =
      chartStatus === 'verified_official' || chartStatus === 'retailer_supplied'
        ? 'verified'
        : chartStatus === 'stale'
          ? 'marked_stale'
          : chartStatus === 'rejected'
            ? 'rejected'
            : 'updated';

    const audit = {
      audit_id: `aud_${Date.now().toString(36)}`,
      entity_type: 'size_chart' as const,
      entity_id: chartId,
      action: action as 'verified' | 'marked_stale' | 'rejected' | 'updated',
      reviewer: reviewerName.trim() || 'Local Reviewer',
      timestamp: now,
      summary: `Saved v${nextVersion} (${formatMeasurementType(chartType)}, ${validRows.length} rows) as "${chartStatus}" for ${editingProduct.title}.`,
    };

    onUpdateDataset(
      {
        ...dataset,
        size_charts: nextCharts,
        measurements: [...otherMeasurements, ...createdMeasurements],
        audit_log: [audit, ...dataset.audit_log],
      },
      `Saved size chart v${nextVersion} (${formatVerificationLabel(chartStatus)}).`
    );
    setEditingProduct(null);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');

    const priceNum = Number.parseFloat(manualPrice);
    const safeUrl = sanitizeRetailerUrl(manualUrl);
    const safeGuide = manualGuideUrl.trim() ? sanitizeRetailerUrl(manualGuideUrl) : undefined;

    if (!manualTitle.trim() || !manualBrand.trim()) {
      setManualError('Brand and Product Title are required.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setManualError('Please enter a valid positive price.');
      return;
    }
    if (!safeUrl) {
      setManualError('Product URL must be a valid https:// or http:// link.');
      return;
    }
    if (manualGuideUrl.trim() && !safeGuide) {
      setManualError('Size guide URL is invalid — leave blank or enter a valid https:// URL.');
      return;
    }

    const now = new Date().toISOString();
    const uid = Date.now().toString(36);
    const productId = `prod_man_${uid}`;
    const extId = manualExternalId.trim() || `MAN-${uid.toUpperCase()}`;

    let brand = dataset.brands.find((b) => b.name.toLowerCase() === manualBrand.trim().toLowerCase());
    const nextBrands = [...dataset.brands];
    if (!brand) {
      brand = {
        brand_id: `brand_${manualBrand.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name: manualBrand.trim(),
        market: 'SG',
        website: safeUrl,
        sizing_systems: ['Manual'],
        notes: 'Added via APTUM Admin Studio manual entry.',
      };
      nextBrands.push(brand);
    }

    const newProduct: Product = {
      product_id: productId,
      retailer_id: dataset.retailers[0]?.retailer_id ?? 'ret_manual',
      brand_id: brand.brand_id,
      external_product_id: extId,
      title: manualTitle.trim(),
      category: manualCategory,
      description: 'Manually entered record awaiting chart verification and publishing.',
      product_url: safeUrl,
      size_guide_url: safeGuide ?? undefined,
      currency: 'SGD',
      price: priceNum,
      fit_label: manualFit,
      fabric: cleanFabricText(manualFabric),
      market: 'SG',
      status: 'draft',
      data_origin: 'manual_entry',
      first_seen_at: now,
      last_seen_at: now,
    };

    const sizeLabels = Array.from(
      new Set(
        manualSizes
          .split(/[|;,]/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );
    const newVariants = sizeLabels.map((label, i) => ({
      variant_id: `var_${productId}_${i}`,
      product_id: productId,
      retailer_variant_id: `${extId}-${label}`,
      size_label: label,
      size_system: 'Manual',
      size_type: 'regular' as const,
      colour: 'Unspecified',
      availability: 'unverified_snapshot' as const,
    }));

    const audit = {
      audit_id: `aud_${uid}`,
      entity_type: 'product' as const,
      entity_id: productId,
      action: 'created' as const,
      reviewer: reviewerName.trim() || 'Local Reviewer',
      timestamp: now,
      summary: `Created manual draft "${newProduct.title}" (${extId}) with ${sizeLabels.length} size variant(s).`,
    };

    onUpdateDataset(
      {
        ...dataset,
        brands: nextBrands,
        products: [newProduct, ...dataset.products],
        variants: [...dataset.variants, ...newVariants],
        audit_log: [audit, ...dataset.audit_log],
      },
      `Added "${newProduct.title}" as Draft in Review Queue.`
    );

    setManualExternalId('');
    setManualTitle('');
    setManualPrice('');
    setManualFabric('');
    setManualUrl('');
    setManualGuideUrl('');
    setActiveTab('queue');
    setQueueFilter('draft');
  };

  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wide text-[#60a5fa]">
            APTUM Admin Studio · Catalog &amp; Provenance
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-[-0.02em] text-[#f5f5f7] sm:text-4xl">
            Product, Photo &amp; Chart Review
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
            Attach exact licensed product photos (paste, drag-and-drop, bulk SKU match, or URL), import CSV/JSON catalogs, verify typed size charts, and publish approved items to APTUM.
          </p>
        </div>

        <label className="flex flex-col gap-1 text-xs font-semibold text-[#a1a1aa]">
          <span>Active Reviewer Name</span>
          <input
            type="text"
            value={reviewerName}
            onChange={(e) => setReviewerName(e.target.value)}
            className="h-9 w-52 rounded-md border border-[#23232c] bg-[#121217] px-3 text-sm font-normal text-[#f5f5f7] focus:border-[#3b82f6]/60 focus:outline-none"
          />
        </label>
      </div>

      {/* Prototype Security Reminder */}
      <div className="mt-5 flex items-start gap-2.5 rounded-md border border-[#f59e0b]/30 bg-[#f59e0b]/10 px-4 py-3 text-xs text-[#fcd34d]">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#fbbf24]" />
        <span>
          <strong>Local prototype console:</strong> changes are saved in this browser only. Protect admin routes with server-side authentication before public deployment.
        </span>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-[#23232c] bg-[#121217] p-4">
          <p className="font-display text-[1.75rem] font-medium text-[#f5f5f7] tabular-nums">{stats.total}</p>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">
            Total products ({stats.drafts} draft{stats.drafts === 1 ? '' : 's'})
          </p>
        </div>
        <div className="rounded-lg border border-[#23232c] bg-[#121217] p-4">
          <p className="font-display text-[1.75rem] font-medium text-[#60a5fa] tabular-nums">{stats.verified}</p>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">Verified size charts</p>
        </div>
        <div className="rounded-lg border border-[#23232c] bg-[#121217] p-4">
          <p className="font-display text-[1.75rem] font-medium text-[#f5f5f7] tabular-nums">
            {stats.exactPhotos} / {stats.total}
          </p>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">Exact photos attached</p>
        </div>
        <div className="rounded-lg border border-[#23232c] bg-[#121217] p-4">
          <p className="font-display text-[1.75rem] font-medium text-[#fbbf24] tabular-nums">{stats.linkOnly}</p>
          <p className="mt-0.5 text-xs text-[#a1a1aa]">Retailer guide link only</p>
        </div>
      </div>

      {/* Segmented Workspace Tabs */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-b border-[#23232c] pb-4">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#16161d] p-1">
          {(
            [
              ['queue', 'Review Queue'],
              ['import', 'Import CSV / JSON'],
              ['manual', 'Manual Entry'],
              ['audit', `Audit Log (${dataset.audit_log.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === id
                  ? 'bg-[#121217] text-[#f5f5f7] shadow-xs'
                  : 'text-[#a1a1aa] hover:text-[#f5f5f7]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onExportCanonical}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#23232c] bg-[#121217] px-3.5 py-2 text-xs font-semibold text-[#f5f5f7] hover:border-[#60a5fa]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Canonical JSON</span>
          </button>
          <button
            type="button"
            onClick={onResetDemo}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a1a1aa] underline underline-offset-4 hover:text-[#f5f5f7]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset dataset</span>
          </button>
        </div>
      </div>

      {/* TAB 1: REVIEW QUEUE */}
      {activeTab === 'queue' && (
        <section className="mt-6 space-y-6">
          {/* Inline Photo Upload, Clipboard Paste & Licensed Image URL Panel (pinned above queue when active) */}
          {photoProduct && (
            <div className="rounded-lg border border-[#3b82f6]/60 bg-[#121217] p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232c] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#60a5fa]">Product Photo Manager</p>
                  <h2 className="mt-0.5 font-display text-2xl font-medium text-[#f5f5f7]">
                    {photoProduct.title} ({photoProduct.external_product_id})
                  </h2>
                  <p className="mt-1 text-xs text-[#a1a1aa]">
                    Press <kbd className="rounded border border-[#23232c] bg-[#0e0e13] px-1.5 py-0.5 font-mono text-[11px] text-[#f5f5f7]">Ctrl+V</kbd> / <kbd className="rounded border border-[#23232c] bg-[#0e0e13] px-1.5 py-0.5 font-mono text-[11px] text-[#f5f5f7]">Cmd+V</kbd> anywhere right now to paste a copied image, drop a file below, or save a licensed/affiliate image URL.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {sanitizeRetailerUrl(photoProduct.product_url) && (
                    <a
                      href={sanitizeRetailerUrl(photoProduct.product_url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#60a5fa] underline underline-offset-4 hover:text-[#f5f5f7]"
                    >
                      <span>Open retailer listing</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPhotoProduct(null)}
                    className="text-xs font-medium text-[#a1a1aa] underline underline-offset-4 hover:text-[#f5f5f7]"
                  >
                    Close
                  </button>
                </div>
              </div>

              {photoError && (
                <div className="mt-4 rounded-md border border-[#ef4444]/35 bg-[#ef4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#f87171]">
                  {photoError}
                </div>
              )}

              <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
                <div className="md:col-span-4">
                  <div className="aspect-[4/3] overflow-hidden rounded-md border border-[#23232c] bg-[#16161d]">
                    <img
                      src={resolveCleanedImageUrl(photoProduct.image_url) || getStudioLookbookImage(photoProduct)}
                      alt={photoProduct.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-[#a1a1aa]">
                    {photoProduct.image_url
                      ? `Showing exact photo · ${photoProduct.image_source_note || 'Attached'}`
                      : 'Currently showing APTUM studio category preview'}
                  </p>
                  {photoProduct.image_url && (
                    <button
                      type="button"
                      onClick={() => updateProductImage(photoProduct, undefined, '')}
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#f87171] underline underline-offset-4"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Revert to studio preview</span>
                    </button>
                  )}
                </div>

                <div className="space-y-4 md:col-span-8">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                    <span>Source / Permission Note (optional)</span>
                    <input
                      type="text"
                      value={photoNoteInput}
                      onChange={(e) => setPhotoNoteInput(e.target.value)}
                      placeholder="e.g. Affiliate feed photo, partner lookbook, or APTUM studio shoot"
                      className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white focus:border-[#3b82f6]/60 focus:outline-none"
                    />
                  </label>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handlePhotoDrop}
                    className={`rounded-md border-2 border-dashed p-5 transition-colors ${
                      dragOver
                        ? 'border-[#3b82f6]/60 bg-[#3b82f6]/15'
                        : 'border-[#23232c] bg-[#0e0e13]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#f5f5f7]">
                          <ClipboardPaste className="h-3.5 w-3.5 text-[#60a5fa]" />
                          <span>Option A: Paste from clipboard, drag &amp; drop, or upload</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                          Auto-compressed locally (JPG, PNG, WebP) so 60+ photos stay fast in your browser.
                        </p>
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-white px-4 py-2 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{photoBusy ? 'Processing…' : 'Choose image'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={photoBusy}
                          onChange={handlePhotoFileSelect}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>

                  <form onSubmit={handlePhotoUrlSave} className="rounded-md border border-[#23232c] p-4">
                    <p className="text-xs font-semibold text-[#f5f5f7]">Option B: Paste licensed / affiliate image URL</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <input
                        type="url"
                        value={photoUrlInput}
                        onChange={(e) => setPhotoUrlInput(e.target.value)}
                        placeholder="https://..."
                        className="h-10 flex-1 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs text-white focus:border-[#3b82f6]/60 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-md border border-[#3f3f4e] bg-[#16161d] px-4 py-2 text-xs font-semibold text-white hover:border-white hover:bg-white hover:text-[#09090b]"
                      >
                        Save URL
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          )}

          {/* Inline Chart Verification Panel (pinned above queue when active) */}
          {editingProduct && (
            <form
              onSubmit={handleSaveChart}
              className="rounded-lg border border-[#3b82f6]/60 bg-[#121217] p-6 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232c] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#60a5fa]">Chart Verification Editor</p>
                  <h2 className="mt-0.5 font-display text-2xl font-medium text-[#f5f5f7]">
                    {editingProduct.title} ({editingProduct.external_product_id})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="text-xs font-medium text-[#a1a1aa] underline underline-offset-4 hover:text-[#f5f5f7]"
                >
                  Cancel
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                  <span>Measurement Type (never conflate)</span>
                  <select
                    value={chartType}
                    onChange={(e) => setChartType(e.target.value as MeasurementType)}
                    className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white"
                  >
                    <option value="flat_lay">Flat-lay garment (measured side-to-side)</option>
                    <option value="finished_garment">Finished garment (full circumference)</option>
                    <option value="body">Body measurement (person&apos;s dimensions)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                  <span>Verification Status</span>
                  <select
                    value={chartStatus}
                    onChange={(e) => setChartStatus(e.target.value as VerificationStatus)}
                    className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white"
                  >
                    <option value="unreviewed">Unreviewed</option>
                    <option value="needs_review">Needs review</option>
                    <option value="verified_official">Verified official</option>
                    <option value="retailer_supplied">Retailer supplied</option>
                    <option value="licensed">Licensed</option>
                    <option value="stale">Stale — recheck needed</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                  <span>Conversion Rule</span>
                  <select
                    value={chartType === 'finished_garment' ? chartConversion : 'none'}
                    disabled={chartType !== 'finished_garment'}
                    onChange={(e) =>
                      setChartConversion(e.target.value as 'none' | 'half_circumference_flat_approx')
                    }
                    className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white disabled:bg-[#0e0e13] disabled:text-[#71717a]"
                  >
                    <option value="none">None (direct like-for-like only)</option>
                    <option value="half_circumference_flat_approx">
                      Divide garment circumference by 2 (approx flat width)
                    </option>
                  </select>
                </label>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                  <span>Official Source URL</span>
                  <input
                    type="url"
                    required
                    value={chartSourceUrl}
                    onChange={(e) => setChartSourceUrl(e.target.value)}
                    className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
                  <span>Provenance &amp; Reviewer Notes</span>
                  <input
                    type="text"
                    value={chartNotes}
                    onChange={(e) => setChartNotes(e.target.value)}
                    className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-xs font-normal text-white"
                  />
                </label>
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#f5f5f7]">
                    Typed Measurements (raw values preserved; inches auto-normalized to cm)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setChartRows((prev) => [
                        ...prev,
                        { size_label: '', measurement_name: 'body_width', raw_value: '', raw_unit: 'cm' },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#60a5fa] underline underline-offset-4"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add row</span>
                  </button>
                </div>

                <div className="mt-2.5 space-y-2">
                  {chartRows.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <input
                        type="text"
                        placeholder="Size (e.g. M)"
                        value={row.size_label}
                        onChange={(e) =>
                          setChartRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, size_label: e.target.value } : r))
                          )
                        }
                        className="col-span-3 h-9 rounded-md border border-[#23232c] bg-[#0e0e13] px-2.5 text-xs text-white"
                      />
                      <select
                        value={row.measurement_name}
                        onChange={(e) =>
                          setChartRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, measurement_name: e.target.value } : r
                            )
                          )
                        }
                        className="col-span-4 h-9 rounded-md border border-[#23232c] bg-[#0e0e13] px-2.5 text-xs text-white"
                      >
                        <option value="body_width">body_width (flat chest)</option>
                        <option value="bust_circumference">bust_circumference (garment)</option>
                        <option value="body_chest">body_chest (body chart)</option>
                        <option value="body_waist">body_waist (body chart)</option>
                        <option value="body_length">body_length</option>
                      </select>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Value"
                        value={row.raw_value}
                        onChange={(e) =>
                          setChartRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, raw_value: e.target.value } : r))
                          )
                        }
                        className="col-span-2 h-9 rounded-md border border-[#23232c] bg-[#0e0e13] px-2.5 font-mono text-xs text-white tabular-nums"
                      />
                      <select
                        value={row.raw_unit}
                        onChange={(e) =>
                          setChartRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, raw_unit: e.target.value as MeasurementUnit } : r
                            )
                          )
                        }
                        className="col-span-2 h-9 rounded-md border border-[#23232c] bg-[#121217] px-2 text-xs"
                      >
                        <option value="cm">cm</option>
                        <option value="in">in</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setChartRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 text-xs text-[#f87171] hover:underline"
                      >
                        Del
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-3 border-t border-[#23232c] pt-4">
                <button
                  type="submit"
                  className="rounded-md bg-white px-5 py-2.5 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
                >
                  Save versioned chart
                </button>
              </div>
            </form>
          )}

          {/* Queue Filter & Bulk Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', 'All'],
                  ['draft', `Drafts (${stats.drafts})`],
                  ['published', 'Published'],
                  ['verified', 'Verified Charts'],
                  ['studio_preview', 'Needs Exact Photo'],
                  ['no_chart', 'No Chart Yet'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setQueueFilter(key)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    queueFilter === key
                      ? 'border-white bg-white text-[#09090b]'
                      : 'border-[#23232c] bg-[#121217] text-[#a1a1aa] hover:border-[#60a5fa] hover:text-[#f5f5f7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label
                title="Upload multiple images named with product IDs or SKUs (e.g. 482788.jpg) to match automatically"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-[#23232c] bg-[#121217] px-3 text-xs font-semibold text-[#f5f5f7] hover:border-[#60a5fa]"
              >
                <Images className="h-3.5 w-3.5 text-[#60a5fa]" />
                <span>{bulkBusy ? 'Matching…' : 'Bulk match photos'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={bulkBusy}
                  onChange={handleBulkPhotoUpload}
                  className="sr-only"
                />
              </label>

              {stats.drafts > 0 && (
                <button
                  type="button"
                  onClick={handlePublishAllDrafts}
                  className="h-9 rounded-md bg-[#09090b] px-3.5 text-xs font-semibold text-white hover:bg-[#e4e4e7]"
                >
                  Publish all {stats.drafts} draft{stats.drafts === 1 ? '' : 's'}
                </button>
              )}
              <input
                type="search"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Filter queue by title, brand, or SKU…"
                className="h-9 w-full rounded-md border border-[#23232c] bg-[#121217] px-3 text-xs text-[#f5f5f7] sm:w-60 focus:border-[#3b82f6]/60 focus:outline-none"
              />
            </div>
          </div>

          {bulkSummary && (
            <div className="rounded-md border border-[#3b82f6]/35 bg-[#3b82f6]/15 px-4 py-2.5 text-xs text-[#f5f5f7]">
              {bulkSummary}
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-[#23232c] bg-[#121217]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#23232c] bg-[#0e0e13] text-[#a1a1aa]">
                    <th className="px-4 py-3 font-medium">Brand &amp; Product</th>
                    <th className="px-4 py-3 font-medium">Photo</th>
                    <th className="px-4 py-3 font-medium">Price</th>
                    <th className="px-4 py-3 font-medium">Storefront</th>
                    <th className="px-4 py-3 font-medium">Chart Verification</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23232c]">
                  {filteredQueue.map((product) => {
                    const chart = dataset.size_charts.find((c) => c.product_id === product.product_id);
                    const safeUrl = sanitizeRetailerUrl(product.product_url);
                    const hasExactPhoto = Boolean(product.image_url);
                    return (
                      <tr key={product.product_id} className="hover:bg-[#f9fafb]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-12 shrink-0 overflow-hidden rounded border border-[#23232c] bg-[#16161d]">
                              <img
                                src={resolveCleanedImageUrl(product.image_url) || getStudioLookbookImage(product)}
                                alt={product.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div>
                              <div className="font-semibold text-[#f5f5f7]">{product.title}</div>
                              <div className="mt-0.5 text-[11px] text-[#a1a1aa]">
                                {brandById.get(product.brand_id) ?? 'Brand'} · {product.category} ·{' '}
                                <span className="font-mono">{product.external_product_id}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`font-medium ${
                              hasExactPhoto ? 'text-[#60a5fa]' : 'text-[#a1a1aa]'
                            }`}
                          >
                            {hasExactPhoto ? 'Exact photo' : 'Studio preview'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[#f5f5f7] tabular-nums">
                          {formatProductPrice(product.price, product.currency, '—')}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={`font-medium ${
                              product.status === 'published' ? 'text-[#60a5fa]' : 'text-[#fbbf24]'
                            }`}
                          >
                            {product.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {chart ? (
                            <div>
                              <span className="font-medium text-[#f5f5f7]">
                                {formatVerificationLabel(chart.verification_status)}
                              </span>
                              <div className="text-[11px] text-[#a1a1aa]">
                                {formatMeasurementType(chart.measurement_type)} · v{chart.version}
                              </div>
                            </div>
                          ) : product.size_guide_url ? (
                            <span className="text-[#fbbf24]">Guide link only</span>
                          ) : (
                            <span className="text-[#71717a]">No chart yet</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openPhotoManager(product)}
                              className="inline-flex items-center gap-1 font-medium text-[#f5f5f7] underline decoration-[#3f3f4e] underline-offset-4 hover:decoration-[#60a5fa]"
                            >
                              <Camera className="h-3 w-3 text-[#a1a1aa]" />
                              <span>{hasExactPhoto ? 'Change photo' : 'Add photo'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openChartEditor(product)}
                              className="font-semibold text-[#60a5fa] underline underline-offset-4 hover:text-[#f5f5f7]"
                            >
                              {chart ? 'Review chart' : 'Add chart'}
                            </button>
                            <button
                              type="button"
                              onClick={() => togglePublish(product)}
                              className="rounded border border-[#23232c] bg-[#0e0e13] px-2.5 py-1 font-medium text-[#f5f5f7] hover:border-[#60a5fa]"
                            >
                              {product.status === 'published' ? 'Unpublish' : 'Publish'}
                            </button>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${product.title} retailer link`}
                                className="text-[#a1a1aa] hover:text-[#f5f5f7]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: CSV / JSON IMPORTER */}
      {activeTab === 'import' && (
        <section className="mt-6 space-y-6">
          <div className="rounded-lg border border-[#23232c] bg-[#121217] p-6">
            <h2 className="font-display text-2xl font-medium text-[#f5f5f7]">
              Import CSV or JSON catalog file
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#a1a1aa]">
              Upload catalog JSON (<code className="font-mono">sg-catalog.json</code>,{' '}
              <code className="font-mono">market-catalog.json</code>, or canonical APTUM export) or a CSV spreadsheet (supports optional <code className="font-mono">image_url</code> column). Rows are validated locally before entering the Review Queue as Drafts.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-[#09090b] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e4e4e7]">
                <Upload className="h-3.5 w-3.5" />
                <span>Choose CSV or JSON file</span>
                <input
                  type="file"
                  accept=".csv,.json,application/json,text/csv"
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={handleLoadSyntheticSample}
                className="inline-flex items-center gap-2 rounded-md border border-[#23232c] bg-[#0e0e13] px-4 py-2.5 text-xs font-semibold text-[#f5f5f7] hover:border-[#60a5fa]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Load synthetic demo CSV sample</span>
              </button>
            </div>
          </div>

          {importReport && (
            <div className="rounded-lg border border-[#23232c] bg-[#121217] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23232c] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#60a5fa]">
                    Import Validation Preview · {importReport.format.toUpperCase()}
                  </p>
                  <h3 className="mt-0.5 font-display text-2xl font-medium text-[#f5f5f7]">
                    {importReport.fileName}
                  </h3>
                  <p className="mt-1 text-xs text-[#a1a1aa] tabular-nums">
                    {importReport.totalRows} row(s) parsed ·{' '}
                    <span className="font-semibold text-[#60a5fa]">{importReport.validRows} valid</span> ·{' '}
                    <span className="font-semibold text-[#f87171]">{importReport.errorRows} blocked</span> ·{' '}
                    <span className="font-semibold text-[#fbbf24]">{importReport.warningCount} warning(s)</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setImportReport(null)}
                    className="text-xs font-medium text-[#a1a1aa] underline underline-offset-4"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={importReport.validRows === 0}
                    onClick={handleCommitImport}
                    className="rounded-md bg-[#09090b] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#e4e4e7] disabled:opacity-40"
                  >
                    Commit {importReport.validRows} valid row(s) as Drafts
                  </button>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#23232c] bg-[#0e0e13] text-[#a1a1aa]">
                      <th className="px-3 py-2.5">Row</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Brand / Title</th>
                      <th className="px-3 py-2.5">Price</th>
                      <th className="px-3 py-2.5">Sizes</th>
                      <th className="px-3 py-2.5">Validation Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#23232c]">
                    {importReport.stagedRows.map((row) => (
                      <tr key={row.rowIndex} className={row.hasErrors ? 'bg-[#ef4444]/10/60' : ''}>
                        <td className="px-3 py-2.5 font-mono text-[#a1a1aa] tabular-nums">
                          #{row.rowIndex}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium">
                          {row.hasErrors ? (
                            <span className="inline-flex items-center gap-1 text-[#f87171]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Blocked
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#60a5fa]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Ready
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#f5f5f7]">{row.title || '(missing title)'}</div>
                          <div className="text-[11px] text-[#a1a1aa]">
                            {row.brandName || '(missing brand)'} · {row.fabric}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums">
                          {formatProductPrice(row.price, 'SGD', '—')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-[#a1a1aa]">
                          {row.sizes.length > 0 ? row.sizes.join(', ') : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-[11px]">
                          {row.errors.map((err, i) => (
                            <div key={`e-${i}`} className="font-medium text-[#f87171]">
                              Error: {err}
                            </div>
                          ))}
                          {row.warnings.map((w, i) => (
                            <div key={`w-${i}`} className="text-[#fbbf24]">
                              Note: {w}
                            </div>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-[#60a5fa]">Clean row</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: MANUAL ENTRY */}
      {activeTab === 'manual' && (
        <form
          onSubmit={handleManualSubmit}
          className="mt-6 rounded-lg border border-[#23232c] bg-[#121217] p-6"
        >
          <h2 className="font-display text-2xl font-medium text-[#f5f5f7]">
            Add canonical product record manually
          </h2>
          <p className="mt-1 text-xs text-[#a1a1aa]">
            New entries are saved as unpublished Drafts so you can attach photos and verify a typed size chart before publishing.
          </p>

          {manualError && (
            <div className="mt-4 rounded-md border border-[#ef4444]/35 bg-[#ef4444]/10 px-3.5 py-2.5 text-xs font-medium text-[#f87171]">
              {manualError}
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Brand</span>
              <input
                type="text"
                required
                value={manualBrand}
                onChange={(e) => setManualBrand(e.target.value)}
                placeholder="e.g. Love, Bonito"
                className="h-10 rounded-md border border-[#23232c] px-3 text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Retailer Product ID / SKU</span>
              <input
                type="text"
                value={manualExternalId}
                onChange={(e) => setManualExternalId(e.target.value)}
                placeholder="e.g. E489227-000"
                className="h-10 rounded-md border border-[#23232c] px-3 font-mono text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Category</span>
              <select
                value={manualCategory}
                onChange={(e) => setManualCategory(e.target.value)}
                className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-3 text-sm font-normal"
              >
                <option value="Tops">Tops</option>
                <option value="Button-ups">Button-ups</option>
                <option value="Dresses">Dresses</option>
                <option value="Trousers">Trousers</option>
                <option value="Skirts">Skirts</option>
                <option value="Outerwear">Outerwear</option>
              </select>
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7] sm:col-span-2">
              <span>Product Title</span>
              <input
                type="text"
                required
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="e.g. Women's Supima Cotton Crew Neck T-Shirt"
                className="h-10 rounded-md border border-[#23232c] px-3 text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Price (SGD)</span>
              <input
                type="number"
                required
                min={1}
                step={0.05}
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="e.g. 29.90"
                className="h-10 rounded-md border border-[#23232c] px-3 font-mono text-sm font-normal tabular-nums"
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Fit Label</span>
              <select
                value={manualFit}
                onChange={(e) => setManualFit(e.target.value)}
                className="h-10 rounded-md border border-[#23232c] bg-[#121217] px-3 text-sm font-normal"
              >
                <option value="Fitted">Fitted</option>
                <option value="Regular">Regular</option>
                <option value="Relaxed">Relaxed</option>
                <option value="Oversized">Oversized</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Fabric Composition</span>
              <input
                type="text"
                value={manualFabric}
                onChange={(e) => setManualFabric(e.target.value)}
                placeholder="e.g. 100% Cotton"
                className="h-10 rounded-md border border-[#23232c] px-3 text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Size Labels (comma separated)</span>
              <input
                type="text"
                value={manualSizes}
                onChange={(e) => setManualSizes(e.target.value)}
                placeholder="XS, S, M, L, XL"
                className="h-10 rounded-md border border-[#23232c] px-3 font-mono text-sm font-normal"
              />
            </label>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Official Retailer Product URL</span>
              <input
                type="url"
                required
                value={manualUrl}
                onChange={(e) => setManualUrl(e.target.value)}
                placeholder="https://www.uniqlo.com/sg/en/..."
                className="h-10 rounded-md border border-[#23232c] px-3 text-sm font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-[#f5f5f7]">
              <span>Official Size Guide URL (optional)</span>
              <input
                type="url"
                value={manualGuideUrl}
                onChange={(e) => setManualGuideUrl(e.target.value)}
                placeholder="https://..."
                className="h-10 rounded-md border border-[#23232c] px-3 text-sm font-normal"
              />
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="submit"
              className="rounded-md bg-white px-5 py-2.5 text-xs font-semibold text-[#09090b] hover:bg-[#e4e4e7]"
            >
              Save draft to Review Queue
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: AUDIT LOG */}
      {activeTab === 'audit' && (
        <section className="mt-6 rounded-lg border border-[#23232c] bg-[#121217]">
          <div className="flex items-center gap-2 border-b border-[#23232c] px-5 py-4">
            <History className="h-4 w-4 text-[#60a5fa]" />
            <h2 className="font-display text-xl font-medium text-[#f5f5f7]">
              Verification &amp; Import Audit History
            </h2>
          </div>
          <div className="divide-y divide-[#23232c]">
            {dataset.audit_log.map((entry) => (
              <div
                key={entry.audit_id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs"
              >
                <div>
                  <span className="font-semibold uppercase tracking-wide text-[#60a5fa]">
                    {entry.action}
                  </span>
                  <span className="mx-2 text-[#c7ccd6]" aria-hidden="true">·</span>
                  <span className="text-[#f5f5f7]">{entry.summary}</span>
                </div>
                <div className="font-mono text-[11px] text-[#71717a] tabular-nums">
                  {entry.reviewer} · {entry.timestamp.replace('T', ' ').slice(0, 16)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

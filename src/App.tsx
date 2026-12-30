import { useMemo, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { Camera, ShieldCheck } from 'lucide-react';
import { AiFitScanModal } from './components/AiFitScanModal';
import { AptumLogo } from './components/AptumLogo';
import { CatalogSection } from './components/CatalogSection';
import { CheckAnyItemAccordion } from './components/CheckAnyItemAccordion';
import { FitProfileModal } from './components/FitProfileModal';
import { PolicyModal, type PolicyDocType } from './components/PolicyModal';
import { ContactModal } from './components/ContactModal';
import { ProductDetailDrawer } from './components/ProductDetailDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShortlistSection } from './components/ShortlistSection';
import { StyleElevationCard } from './components/StyleElevationCard';
import { TopBar } from './components/TopBar';
import {
  appendFitFeedbackLedgerEntry,
  clearAllPersonalLocalData,
  downloadJsonFile,
  loadActiveProfileId,
  loadDataset,
  loadDisplayCurrency,
  loadFitFeedbackLedger,
  loadFitProfiles,
  loadSavedIds,
  saveActiveProfileId,
  saveDisplayCurrency,
  saveFitProfiles,
  saveSavedIds,
} from './lib/storage';
import { applyFeedbackCalibration } from './lib/brandCalibration';
import { runViewTransition, triggerHaptic } from './lib/microInteractions';
import { getCurrencyDisplayName } from './lib/sizingEngine';
import type {
  CatalogFitOutcome,
  DisplayCurrencyCode,
  FitFeedbackEntry,
  FitFeedbackOutcome,
  FitNoteDataset,
  FitOutcomeLedgerEntry,
  FitProfile,
  Product,
} from './types/fitnote';

export function App() {
  const [dataset] = useState<FitNoteDataset>(() => loadDataset());
  const [profiles, setProfiles] = useState<FitProfile[]>(() => loadFitProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string | null>(() => {
    const saved = loadFitProfiles();
    const storedActive = loadActiveProfileId();
    if (storedActive && saved.some((p) => p.profile_id === storedActive)) {
      return storedActive;
    }
    return saved[0]?.profile_id ?? null;
  });
  const [sessionProfile, setSessionProfile] = useState<FitProfile | null>(null);

  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedIds());
  const [feedbackLedger, setFeedbackLedger] = useState<FitOutcomeLedgerEntry[]>(() =>
    loadFitFeedbackLedger()
  );
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [aiScanModalOpen, setAiScanModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [policyDoc, setPolicyDoc] = useState<PolicyDocType>(null);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [externalCatalogSearch, setExternalCatalogSearch] = useState<{
    query: string;
    nonce: number;
  } | null>(null);
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrencyCode>(() =>
    loadDisplayCurrency()
  );
  const [toast, setToast] = useState<string>('');

  const handleChangeDisplayCurrency = (next: DisplayCurrencyCode) => {
    setDisplayCurrency(next);
    saveDisplayCurrency(next);
  };

  const dynamicBrandOffsets = useMemo(
    () => applyFeedbackCalibration(feedbackLedger),
    [feedbackLedger]
  );

  const feedbackBySku = useMemo<Record<string, CatalogFitOutcome>>(() => {
    const map: Record<string, CatalogFitOutcome> = {};
    // Ledger is newest-first, so keep the first seen entry per SKU
    for (const entry of feedbackLedger) {
      if (!(entry.sku_id in map)) {
        map[entry.sku_id] = entry.fit_outcome;
      }
    }
    return map;
  }, [feedbackLedger]);

  const activeProfile = useMemo<FitProfile | null>(() => {
    if (sessionProfile) return sessionProfile;
    if (!activeProfileId) return profiles[0] ?? null;
    return profiles.find((p) => p.profile_id === activeProfileId) ?? profiles[0] ?? null;
  }, [sessionProfile, profiles, activeProfileId]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? '' : current));
    }, 3400);
  };

  const handleNavigateSection = (sectionId: string) => {
    if (sectionId === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleShopCatalogQuery = (query: string) => {
    setExternalCatalogSearch({ query, nonce: Date.now() });
    window.setTimeout(() => {
      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const handleOpenProductDetail = (product: Product) => {
    triggerHaptic('tap');
    runViewTransition(() => setSelectedProduct(product));
  };

  const handleCloseProductDetail = () => {
    runViewTransition(() => setSelectedProduct(null));
  };

  const handleToggleSave = (productId: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [productId, ...prev];
      saveSavedIds(next);
      showToast(exists ? 'Removed from saved items.' : 'Saved on this device.');
      return next;
    });
  };

  const handleUpsertProfile = (
    nextProfile: FitProfile,
    mode: 'save_new' | 'update_active' | 'session_only'
  ) => {
    if (mode === 'session_only') {
      setSessionProfile(nextProfile);
      const deptLabel =
        nextProfile.department === 'Men'
          ? "Men's & Unisex"
          : nextProfile.department === 'Women'
            ? "Women's & Unisex"
            : 'matching';
      showToast(`Applied for this session only — showing ${deptLabel} fits.`);
      return;
    }

    setSessionProfile(null);
    setProfiles((prev) => {
      const exists = prev.some((p) => p.profile_id === nextProfile.profile_id);
      const nextList =
        mode === 'update_active' && exists
          ? prev.map((p) => (p.profile_id === nextProfile.profile_id ? nextProfile : p))
          : [nextProfile, ...prev.filter((p) => p.profile_id !== nextProfile.profile_id)];
      saveFitProfiles(nextList);
      return nextList;
    });
    setActiveProfileId(nextProfile.profile_id);
    saveActiveProfileId(nextProfile.profile_id);
    showToast(
      mode === 'save_new'
        ? `Saved "${nextProfile.name || 'New Profile'}" on this device.`
        : `Updated "${nextProfile.name || 'Fit Profile'}" on this device.`
    );
  };

  const handleSelectProfile = (profileId: string) => {
    setSessionProfile(null);
    setActiveProfileId(profileId);
    saveActiveProfileId(profileId);
    const picked = profiles.find((p) => p.profile_id === profileId);
    if (picked) {
      showToast(`Switched active fit to ${picked.name || 'My Fit'}.`);
    }
  };

  const handleDeleteProfile = (profileId: string) => {
    setProfiles((prev) => {
      const next = prev.filter((p) => p.profile_id !== profileId);
      saveFitProfiles(next);
      if (activeProfileId === profileId) {
        const fallbackId = next[0]?.profile_id ?? null;
        setActiveProfileId(fallbackId);
        saveActiveProfileId(fallbackId);
      }
      return next;
    });
    showToast('Deleted fit profile from this device.');
  };

  const handleDeleteAllPersonalData = () => {
    clearAllPersonalLocalData();
    setProfiles([]);
    setActiveProfileId(null);
    setSessionProfile(null);
    setSavedIds([]);
    setFeedbackLedger([]);
    showToast('Deleted all local fit profiles, calibration logs, and saved items.');
  };

  const handleSubmitCatalogFeedback = (payload: {
    product: Product;
    brandName: string;
    sizeSelected: string;
    outcome: CatalogFitOutcome;
  }) => {
    const nextLedger = appendFitFeedbackLedgerEntry({
      measurement_lock: {
        chest_cm: activeProfile?.chest_cm ?? null,
        waist_cm: activeProfile?.waist_cm ?? null,
        hips_cm: activeProfile?.hips_cm ?? null,
        inseam_cm: activeProfile?.inseam_cm ?? null,
        height_cm: activeProfile?.height_cm ?? null,
      },
      brand: payload.brandName,
      sku_id: payload.product.product_id,
      category: payload.product.category,
      size_selected: payload.sizeSelected,
      fit_outcome: payload.outcome,
    });
    setFeedbackLedger(nextLedger);

    const outcomeLabel =
      payload.outcome === 'fits_small'
        ? 'Fits Small'
        : payload.outcome === 'fits_large'
          ? 'Fits Large'
          : payload.outcome === 'returned'
            ? 'Returned'
            : 'Perfect Fit';
    showToast(`Saved "${outcomeLabel}" — calibrating ${payload.brandName} offsets.`);
  };

  const handleRecordFitFeedback = (
    brandName: string,
    productTitle: string,
    category: string,
    sizeLabel: string,
    outcome: FitFeedbackOutcome
  ) => {
    if (!activeProfile) return;

    const entry: FitFeedbackEntry = {
      feedback_id: `fb_${Date.now().toString(36)}`,
      brand_name: brandName,
      product_title: productTitle,
      category,
      size_label: sizeLabel,
      outcome,
      recorded_at: new Date().toISOString(),
    };

    const delta = outcome === 'too_tight' ? 1.5 : outcome === 'too_loose' ? -1.5 : 0;
    const isLowerBody = category === 'Trousers' || category === 'Skirts';
    const isDress = category === 'Dresses';

    const adjust = (val: number | null, shouldAdjust: boolean): number | null => {
      if (val === null || !shouldAdjust || delta === 0) return val;
      return Math.round(Math.min(180, Math.max(45, val + delta)) * 10) / 10;
    };

    const updatedProfile: FitProfile = {
      ...activeProfile,
      chest_cm: adjust(activeProfile.chest_cm, !isLowerBody),
      waist_cm: adjust(activeProfile.waist_cm, true),
      hips_cm: adjust(activeProfile.hips_cm, isLowerBody || isDress),
      fit_feedback: [entry, ...(activeProfile.fit_feedback ?? [])].slice(0, 12),
      updated_at: new Date().toISOString(),
    };

    handleUpsertProfile(
      updatedProfile,
      sessionProfile ? 'session_only' : 'update_active'
    );

    const feedbackMsg =
      outcome === 'perfect'
        ? `Locked "${brandName} ${sizeLabel} — Perfect fit" into APTUM calibration.`
        : `Calibrated APTUM (${outcome === 'too_tight' ? '+1.5 cm' : '-1.5 cm'}) from ${brandName} ${sizeLabel}.`;
    showToast(feedbackMsg);
  };

  const handleRemoveFitFeedback = (profileId: string, feedbackId: string) => {
    if (sessionProfile && sessionProfile.profile_id === profileId) {
      setSessionProfile({
        ...sessionProfile,
        fit_feedback: (sessionProfile.fit_feedback ?? []).filter(
          (f) => f.feedback_id !== feedbackId
        ),
      });
      showToast('Removed try-on calibration entry.');
      return;
    }

    setProfiles((prev) => {
      const next = prev.map((p) =>
        p.profile_id === profileId
          ? {
              ...p,
              fit_feedback: (p.fit_feedback ?? []).filter((f) => f.feedback_id !== feedbackId),
              updated_at: new Date().toISOString(),
            }
          : p
      );
      saveFitProfiles(next);
      return next;
    });
    showToast('Removed try-on calibration entry.');
  };

  const handleExportPersonalData = () => {
    downloadJsonFile(`aptum-my-data-${new Date().toISOString().slice(0, 10)}.json`, {
      exported_at: new Date().toISOString(),
      active_profile_id: activeProfileId,
      fit_profiles: profiles,
      saved_product_ids: savedIds,
      anonymized_fit_feedback_ledger: feedbackLedger,
    });
    showToast('Exported your local APTUM profiles and saved items.');
  };

  const savedProducts = useMemo(() => {
    const map = new Map(dataset.products.map((p) => [p.product_id, p]));
    return savedIds.map((id) => map.get(id)).filter((p): p is Product => Boolean(p));
  }, [dataset.products, savedIds]);

  const selectedBrand = useMemo(
    () =>
      selectedProduct
        ? dataset.brands.find((b) => b.brand_id === selectedProduct.brand_id)
        : undefined,
    [dataset.brands, selectedProduct]
  );

  const publishedProducts = useMemo(
    () => dataset.products.filter((p) => p.status === 'published'),
    [dataset.products]
  );

  const activeBrandCount = useMemo(
    () => new Set(publishedProducts.map((p) => p.brand_id)).size,
    [publishedProducts]
  );

  return (
    <div id="top" className="min-h-screen bg-[#09090b] text-[#f5f5f7]">
      <TopBar
        onNavigateSection={handleNavigateSection}
        savedCount={savedProducts.length}
        profile={activeProfile}
        profileCount={profiles.length}
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenAiScan={() => setAiScanModalOpen(true)}
      />

      <main>
          {/* Futuristic Obsidian Hero */}
          <section className="relative overflow-hidden border-b border-[#23232c] bg-[#09090b] text-[#f5f5f7]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-44 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-[#3b82f6]/[0.09] blur-[130px]"
            />
            <div className="relative mx-auto max-w-4xl px-6 py-14 sm:py-20">
              <div className="flex flex-col items-start">
                <p className="text-xs font-semibold tracking-[0.16em] text-[#60a5fa] uppercase">
                  Cross-Brand Fit Engine
                </p>
                <h1 className="mt-4 max-w-2xl text-balance font-display text-[2.5rem] font-semibold leading-[1.06] tracking-[-0.03em] text-[#ffffff] sm:text-[3.5rem] lg:text-[4rem]">
                  One profile. Every brand&apos;s{' '}
                  <span className="text-[#60a5fa]">exact fit.</span>
                </h1>
                <p className="mt-5 max-w-xl text-[15.5px] leading-[1.65] text-[#a1a1aa]">
                  Scan once with AI or enter your measurements to unlock your exact size across {activeBrandCount} global &amp; regional brands before you buy.
                </p>

                <p className="mt-7 inline-flex items-center gap-1.5 text-xs font-medium text-[#93c5fd]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Photos are taken for fit profile extraction and are immediately deleted.</span>
                </p>

                <div className="mt-3 flex w-full max-w-3xl flex-col gap-3.5 sm:flex-row sm:items-center sm:gap-3.5">
                  <button
                    type="button"
                    onClick={() => setAiScanModalOpen(true)}
                    className="group relative inline-flex w-full shrink-0 items-center justify-center gap-3 rounded-xl bg-gradient-to-r from-[#ffffff] via-[#f4f8ff] to-[#dbeafe] px-7 py-4 text-[15.5px] font-semibold tracking-[-0.01em] text-[#09090b] shadow-[0_0_32px_rgba(96,165,250,0.32)] ring-1 ring-[#60a5fa]/45 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_0_42px_rgba(96,165,250,0.48)] active:translate-y-0 sm:w-auto sm:min-w-[235px]"
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#2563eb]/12 text-[#2563eb] transition-transform duration-200 group-hover:scale-105">
                      <Camera className="h-4 w-4" />
                    </span>
                    <span>Start AI Fit Scan</span>
                  </button>

                  <div className="flex w-full items-center gap-2.5 sm:w-auto">
                    <button
                      type="button"
                      onClick={() => handleNavigateSection('catalog')}
                      className="flex-1 whitespace-nowrap rounded-xl border border-[#272732] bg-[#121217]/80 px-4 py-3 text-[13px] font-medium text-[#d4d4dc] transition-colors hover:border-[#60a5fa]/50 hover:bg-[#191920] hover:text-[#ffffff] sm:flex-none"
                    >
                      Browse categories
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileModalOpen(true)}
                      className="flex-1 whitespace-nowrap rounded-xl border border-[#272732] bg-[#121217]/50 px-4 py-3 text-[13px] font-medium text-[#a1a1aa] transition-colors hover:border-[#60a5fa]/50 hover:bg-[#191920] hover:text-[#ffffff] sm:flex-none"
                    >
                      {profiles.length > 0 ? 'Manage profiles' : 'Enter manually'}
                    </button>
                  </div>
                </div>

                {/* Isolated Check Any Item (Beta) collapsible dropdown */}
                <CheckAnyItemAccordion profile={activeProfile} />

                {/* Clean minimal secondary links */}
                <div className="mt-6 flex flex-wrap items-center gap-5 text-xs text-[#7e7e8c]">
                  <button
                    type="button"
                    onClick={() => setPolicyDoc('methodology')}
                    className="text-[#a1a1aa] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff] hover:decoration-[#60a5fa]"
                  >
                    How it works
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('style-elevation')}
                    className="text-[#a1a1aa] underline decoration-[#343442] underline-offset-4 transition-colors hover:text-[#ffffff] hover:decoration-[#60a5fa]"
                  >
                    Elevate your style
                  </button>
                </div>
              </div>
            </div>
          </section>

          <CatalogSection
            products={dataset.products}
            brands={dataset.brands}
            charts={dataset.size_charts}
            measurements={dataset.measurements}
            profile={activeProfile}
            profiles={profiles}
            isSessionOnlyProfile={Boolean(sessionProfile)}
            savedIds={savedIds}
            dynamicBrandOffsets={dynamicBrandOffsets}
            feedbackBySku={feedbackBySku}
            onSubmitFitFeedback={handleSubmitCatalogFeedback}
            onToggleSave={handleToggleSave}
            onSelectProduct={handleOpenProductDetail}
            onOpenProfile={() => setProfileModalOpen(true)}
            onSelectProfile={handleSelectProfile}
            onOpenAiScan={() => setAiScanModalOpen(true)}
            externalSearch={externalCatalogSearch}
            displayCurrency={displayCurrency}
            onChangeDisplayCurrency={handleChangeDisplayCurrency}
          />

          <section
            id="style-elevation"
            aria-label="Elevate Your Style"
            className="border-t border-[#23232c] bg-[#09090b] py-10"
          >
            <div className="mx-auto max-w-6xl px-6">
              <StyleElevationCard
                profile={activeProfile}
                dynamicBrandOffsets={dynamicBrandOffsets}
                onOpenAiScan={() => setAiScanModalOpen(true)}
                onShopPiece={handleShopCatalogQuery}
              />
            </div>
          </section>

          <ShortlistSection
            savedProducts={savedProducts}
            brands={dataset.brands}
            displayCurrency={displayCurrency}
            onRemove={handleToggleSave}
            onClearAll={() => {
              setSavedIds([]);
              saveSavedIds([]);
              showToast('Cleared all saved items.');
            }}
            onExportPersonalData={handleExportPersonalData}
            onSelectProduct={handleOpenProductDetail}
          />
      </main>

      {/* Obsidian Architectural Footer */}
      <footer className="border-t border-[#1f1f29] bg-[#09090b] py-12 text-[#8b8b9b]">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-start">
            {/* Left: Brand Wordmark, Tagline & Core Links */}
            <div className="space-y-3">
              <AptumLogo surface="dark" size="sm" />
              <p className="text-xs text-[#8b8b9b]">
                One profile. Every brand&apos;s exact fit.
              </p>
              <nav
                aria-label="Footer navigation"
                className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-[#7e7e8c]"
              >
                <button
                  type="button"
                  onClick={() => setPolicyDoc('methodology')}
                  className="transition-colors hover:text-[#ffffff] hover:underline underline-offset-4"
                >
                  How It Works
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyDoc('privacy')}
                  className="transition-colors hover:text-[#ffffff] hover:underline underline-offset-4"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setPolicyDoc('terms')}
                  className="transition-colors hover:text-[#ffffff] hover:underline underline-offset-4"
                >
                  Copyright &amp; Terms
                </button>
                <button
                  type="button"
                  onClick={() => setContactModalOpen(true)}
                  className="font-medium text-[#60a5fa] transition-colors hover:text-[#93c5fd] hover:underline underline-offset-4"
                >
                  Contact Us
                </button>
                <PWAInstallButton />
              </nav>
            </div>

            {/* Right: Connect With Us Social Icon Links */}
            <div className="flex flex-col items-start gap-2.5 sm:items-end">
              <p className="text-[11px] font-medium tracking-[0.14em] text-[#7e7e8c] uppercase">
                Connect with us
              </p>
              <div className="flex items-center gap-2.5">
                <a
                  href="https://www.linkedin.com/company/aptumsg/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="APTUM on LinkedIn"
                  className="group inline-flex items-center gap-2 rounded-lg border border-[#1f1f29] bg-[#101015] px-3 py-2 text-xs font-medium text-[#a1a1aa] transition-colors hover:border-[#38bdf8]/45 hover:bg-[#131922] hover:text-[#ffffff]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="h-4 w-4 text-[#8b8b9b] transition-colors group-hover:text-[#38bdf8]"
                  >
                    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                    <rect width="4" height="12" x="2" y="9" />
                    <circle cx="4" cy="4" r="2" />
                  </svg>
                  <span>LinkedIn</span>
                </a>
                <a
                  href="https://www.instagram.com/aptumsg"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="APTUM on Instagram"
                  className="group inline-flex items-center gap-2 rounded-lg border border-[#1f1f29] bg-[#101015] px-3 py-2 text-xs font-medium text-[#a1a1aa] transition-colors hover:border-[#38bdf8]/45 hover:bg-[#131922] hover:text-[#ffffff]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="h-4 w-4 text-[#8b8b9b] transition-colors group-hover:text-[#38bdf8]"
                  >
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                  <span>Instagram</span>
                </a>
              </div>
            </div>
          </div>

          {/* Subtle Bottom Bar */}
          <div className="mt-8 flex flex-col gap-2 border-t border-[#181820] pt-5 text-[11px] leading-relaxed text-[#6b6b7a] sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 APTUM SG. All rights reserved.</p>
            <p>
              All prices shown in {getCurrencyDisplayName(displayCurrency)}. Trademarks belong to their respective brands ·{' '}
              <button
                type="button"
                onClick={() => setContactModalOpen(true)}
                className="text-[#8b8b9b] underline underline-offset-2 transition-colors hover:text-[#ffffff]"
              >
                support@aptumsg.com
              </button>
            </p>
          </div>
        </div>
      </footer>

      <ProductDetailDrawer
        product={selectedProduct}
        brand={selectedBrand}
        variants={dataset.variants}
        charts={dataset.size_charts}
        measurements={dataset.measurements}
        profile={activeProfile}
        dynamicBrandOffsets={dynamicBrandOffsets}
        recordedCatalogOutcome={
          selectedProduct ? (feedbackBySku[selectedProduct.product_id] ?? null) : null
        }
        onSubmitCatalogFeedback={handleSubmitCatalogFeedback}
        isSaved={selectedProduct ? savedIds.includes(selectedProduct.product_id) : false}
        onClose={handleCloseProductDetail}
        onToggleSave={handleToggleSave}
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenAiScan={() => {
          setSelectedProduct(null);
          setAiScanModalOpen(true);
        }}
        onRecordFitFeedback={handleRecordFitFeedback}
        displayCurrency={displayCurrency}
      />

      <FitProfileModal
        open={profileModalOpen}
        activeProfile={activeProfile}
        profiles={profiles}
        brands={dataset.brands}
        charts={dataset.size_charts}
        measurements={dataset.measurements}
        onClose={() => setProfileModalOpen(false)}
        onSaveProfile={(next, isNew) =>
          handleUpsertProfile(next, isNew ? 'save_new' : 'update_active')
        }
        onSelectProfile={handleSelectProfile}
        onDeleteProfile={handleDeleteProfile}
        onRemoveFitFeedback={handleRemoveFitFeedback}
        onDeleteAll={handleDeleteAllPersonalData}
        onSwitchToAiScan={() => setAiScanModalOpen(true)}
      />

      <AiFitScanModal
        open={aiScanModalOpen}
        activeProfile={activeProfile}
        savedProfiles={profiles}
        brands={dataset.brands}
        charts={dataset.size_charts}
        measurements={dataset.measurements}
        onClose={() => setAiScanModalOpen(false)}
        onSaveProfile={(nextProfile, mode) => {
          handleUpsertProfile(nextProfile, mode);
          window.setTimeout(() => {
            document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        }}
        onShopCatalogPiece={(query) => {
          handleShopCatalogQuery(query);
        }}
      />

      <PolicyModal doc={policyDoc} onClose={() => setPolicyDoc(null)} />
      <ContactModal
        open={contactModalOpen}
        onClose={() => setContactModalOpen(false)}
        onToast={showToast}
      />

      {/* Crisp Dark Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[#343442] bg-[#16161d] px-5 py-2.5 text-xs font-medium text-[#f5f5f7] shadow-2xl"
        >
          {toast}
        </div>
      )}
      <Analytics />
    </div>
  );
}

export default App;

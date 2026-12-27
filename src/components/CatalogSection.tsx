import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Camera,
  ExternalLink,
  Ruler,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  type FitCutFilter,
  matchesFitCutFilter,
  searchCatalogProducts,
} from '../lib/catalogSearch';
import { getAvailableColors } from '../lib/colorSwatches';
import { runViewTransition, triggerHaptic } from '../lib/microInteractions';
import {
  cleanFabricText,
  compareBodyProfileToChart,
  convertPriceToSgd,
  DISPLAY_CURRENCY_OPTIONS,
  formatProductPrice,
  getPublicSizingStatus,
  resolveChartsForProduct,
  sanitizeRetailerUrl,
} from '../lib/sizingEngine';
import {
  CATALOG_GROUP_ORDER,
  type CatalogGroup,
  compareByAlphabetical,
  getBuildDisplayLabel,
  getCategoryStyleGuidance,
  productMatchesCatalogGroup,
  scoreProductForProfile,
  sortByPopularityThenAlphabetical,
  sortByStyleThenAlphabetical,
} from '../lib/styleRecommendations';
import type { DynamicBrandOffsetState } from '../lib/brandCalibration';
import { evaluateGarmentFit } from '../lib/fitEngine';
import { STUDIO_ASSETS } from '../lib/studioLookbook';
import type {
  Brand,
  CatalogFitOutcome,
  DisplayCurrencyCode,
  FitProfile,
  Measurement,
  Product,
  PublicSizingStatus,
  SizeChart,
} from '../types/fitnote';
import { ColorSwatches } from './ColorSwatches';
import { ProductMedia } from './ProductMedia';

type CatalogDepartmentScope = 'all' | 'Men' | 'Women' | 'Unisex';

interface CatalogSectionProps {
  products: Product[];
  brands: Brand[];
  charts: SizeChart[];
  measurements: Measurement[];
  profile: FitProfile | null;
  profiles: FitProfile[];
  isSessionOnlyProfile?: boolean;
  savedIds: string[];
  dynamicBrandOffsets?: DynamicBrandOffsetState;
  feedbackBySku?: Record<string, CatalogFitOutcome>;
  onSubmitFitFeedback?: (payload: {
    product: Product;
    brandName: string;
    sizeSelected: string;
    outcome: CatalogFitOutcome;
  }) => void;
  onToggleSave: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onOpenProfile: () => void;
  onSelectProfile: (profileId: string) => void;
  onOpenAiScan: () => void;
  externalSearch?: { query: string; nonce: number } | null;
  displayCurrency?: DisplayCurrencyCode;
  onChangeDisplayCurrency?: (currency: DisplayCurrencyCode) => void;
}

const GROUP_META: Record<
  CatalogGroup,
  {
    displayTitle: string;
    subtitle: string;
    menCover: string;
    womenCover: string;
  }
> = {
  Tops: {
    displayTitle: 'Tops',
    subtitle: 'Tees, tanks, button-ups, polos & knits',
    menCover: STUDIO_ASSETS.navySlimTee,
    womenCover: STUDIO_ASSETS.whiteCrewTee,
  },
  Bottoms: {
    displayTitle: 'Bottoms',
    subtitle: 'Jeans, trousers, chinos & shorts',
    menCover: STUDIO_ASSETS.khakiChinoTrousers,
    womenCover: STUDIO_ASSETS.charcoalTrousers,
  },
  Jackets: {
    displayTitle: 'Jackets',
    subtitle: 'Blazers, bombers, overshirts & outerwear',
    menCover: STUDIO_ASSETS.utilityOvershirt,
    womenCover: STUDIO_ASSETS.blackTailoredBlazer,
  },
  Dresses: {
    displayTitle: 'Dresses',
    subtitle: 'Midi, satin, shirt dresses & skirts',
    menCover: STUDIO_ASSETS.neutralLinenDress,
    womenCover: STUDIO_ASSETS.satinMidiDress,
  },
};

function matchesDepartmentScope(
  productGender: string | undefined,
  scope: CatalogDepartmentScope
): boolean {
  if (scope === 'all') return true;
  if (scope === 'Men') return productGender === 'Men' || productGender === 'Unisex';
  if (scope === 'Women') return productGender === 'Women' || productGender === 'Unisex';
  return productGender === 'Unisex';
}

export const CatalogSection: React.FC<CatalogSectionProps> = ({
  products,
  brands,
  charts,
  measurements,
  profile,
  profiles,
  isSessionOnlyProfile = false,
  savedIds,
  dynamicBrandOffsets,
  feedbackBySku,
  onSubmitFitFeedback,
  onToggleSave,
  onSelectProduct,
  onOpenProfile,
  onSelectProfile,
  onOpenAiScan,
  externalSearch,
  displayCurrency = 'SGD',
  onChangeDisplayCurrency,
}) => {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'' | CatalogGroup>('');
  const [fitCutFilter, setFitCutFilter] = useState<FitCutFilter>('');
  const [departmentScope, setDepartmentScope] = useState<CatalogDepartmentScope>(() =>
    profile?.department === 'Men' || profile?.department === 'Women' ? profile.department : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<'' | PublicSizingStatus>('');
  const [sortBy, setSortBy] = useState<'popular' | 'recommended' | 'az' | 'low' | 'high' | 'brand'>(
    'popular'
  );
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [visibleCount, setVisibleCount] = useState<number>(12);

  useEffect(() => {
    setVisibleCount(12);
  }, [search, brandFilter, categoryFilter, fitCutFilter, departmentScope, statusFilter, sortBy]);

  useEffect(() => {
    if (!externalSearch?.query) return;
    setBrandFilter('');
    setCategoryFilter('');
    setFitCutFilter('');
    setStatusFilter('');
    setSearch(externalSearch.query);
    setSortBy('popular');
  }, [externalSearch]);

  // Keep department synced with active profile; default sort stays Most popular brands
  useEffect(() => {
    if (profile?.department === 'Men' || profile?.department === 'Women') {
      setDepartmentScope(profile.department);
      setBrandFilter('');
      setCategoryFilter('');
      setFitCutFilter('');
      setSortBy('popular');
    } else if (!profile) {
      setDepartmentScope('all');
      setSortBy('popular');
    }
  }, [profile?.department, profile?.profile_id, profile]);

  const brandById = useMemo(() => new Map(brands.map((b) => [b.brand_id, b])), [brands]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const publishedProducts = useMemo(
    () => products.filter((p) => p.status === 'published'),
    [products]
  );

  const hasProfileMeasurements = Boolean(
    profile && (profile.chest_cm || profile.waist_cm || profile.hips_cm)
  );

  const enriched = useMemo(() => {
    return publishedProducts.map((product) => {
      const brandName = brandById.get(product.brand_id)?.name ?? 'Unknown brand';
      const resolved = resolveChartsForProduct(product, charts, measurements);
      const sizingStatus = getPublicSizingStatus(product, charts, measurements);
      const bodyMatch =
        hasProfileMeasurements && resolved.bodyChart
          ? compareBodyProfileToChart(resolved.bodyChart, measurements, profile, product.category)
          : null;
      const styleScore = scoreProductForProfile(product, profile);
      return { product, brandName, resolved, sizingStatus, bodyMatch, styleScore };
    });
  }, [publishedProducts, brandById, charts, measurements, profile, hasProfileMeasurements]);

  const scopedEnriched = useMemo(
    () =>
      enriched.filter(({ product }) =>
        matchesDepartmentScope(product.gender_context, departmentScope)
      ),
    [enriched, departmentScope]
  );

  const availableBrands = useMemo(
    () =>
      Array.from(new Set(scopedEnriched.map((e) => e.brandName))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [scopedEnriched]
  );

  const orderedGroups = useMemo<CatalogGroup[]>(() => {
    return CATALOG_GROUP_ORDER.filter((group) => {
      const count = scopedEnriched.filter((e) => productMatchesCatalogGroup(e.product, group)).length;
      if (departmentScope === 'Men' && group === 'Dresses' && count <= 1) return false;
      return count > 0;
    });
  }, [scopedEnriched, departmentScope]);

  const categorySummaries = useMemo(() => {
    return orderedGroups.map((group) => {
      const items = scopedEnriched.filter((e) => productMatchesCatalogGroup(e.product, group));
      const brandCount = new Set(items.map((e) => e.brandName)).size;
      const meta = GROUP_META[group];
      const coverImage = departmentScope === 'Men' ? meta.menCover : meta.womenCover;
      return {
        group,
        displayTitle: meta.displayTitle,
        subtitle: meta.subtitle,
        count: items.length,
        brandCount,
        coverImage,
      };
    });
  }, [orderedGroups, scopedEnriched, departmentScope]);

  const isViewingItems = Boolean(
    categoryFilter || brandFilter || search.trim() || fitCutFilter || statusFilter
  );

  const { filtered, isClosestSearchMatch } = useMemo(() => {
    if (!isViewingItems) return { filtered: [], isClosestSearchMatch: false };

    const applyDropdownFilters = (source: typeof scopedEnriched) =>
      source.filter(({ product, brandName, sizingStatus }) => {
        if (brandFilter && brandName !== brandFilter) return false;
        if (categoryFilter && !productMatchesCatalogGroup(product, categoryFilter)) return false;
        if (fitCutFilter && !matchesFitCutFilter(product, fitCutFilter)) return false;
        if (statusFilter && sizingStatus !== statusFilter) return false;
        return true;
      });

    const trimmedSearch = search.trim();
    const baseList = applyDropdownFilters(scopedEnriched);

    let resultItems = baseList;
    let isClosestMatch = false;

    if (trimmedSearch) {
      const primarySearch = searchCatalogProducts(baseList, trimmedSearch);
      if (!primarySearch.isClosestMatch && primarySearch.items.length > 0) {
        resultItems = primarySearch.items;
      } else {
        // If user described something across another department (e.g. typed "sleeveless woman top" while on Men tab),
        // also check full catalog before falling back to closest matches.
        const globalSearch = searchCatalogProducts(applyDropdownFilters(enriched), trimmedSearch);
        if (!globalSearch.isClosestMatch && globalSearch.items.length > 0) {
          resultItems = globalSearch.items;
        } else if (primarySearch.items.length > 0) {
          resultItems = primarySearch.items;
          isClosestMatch = true;
        } else {
          resultItems = globalSearch.items;
          isClosestMatch = globalSearch.isClosestMatch;
        }
      }
    }

    let sorted = [...resultItems];
    if (sortBy === 'low') {
      sorted.sort((a, b) => {
        const diff =
          (convertPriceToSgd(a.product.price, a.product.currency) ?? Number.POSITIVE_INFINITY) -
          (convertPriceToSgd(b.product.price, b.product.currency) ?? Number.POSITIVE_INFINITY);
        return diff !== 0 ? diff : compareByAlphabetical(a, b);
      });
    } else if (sortBy === 'high') {
      sorted.sort((a, b) => {
        const diff =
          (convertPriceToSgd(b.product.price, b.product.currency) ?? -1) -
          (convertPriceToSgd(a.product.price, a.product.currency) ?? -1);
        return diff !== 0 ? diff : compareByAlphabetical(a, b);
      });
    } else if (sortBy === 'brand') {
      sorted.sort((a, b) => {
        const brandCmp = a.brandName.localeCompare(b.brandName, undefined, { sensitivity: 'base' });
        return brandCmp !== 0 ? brandCmp : compareByAlphabetical(a, b);
      });
    } else if (sortBy === 'az') {
      sorted.sort(compareByAlphabetical);
    } else if (sortBy === 'recommended' && profile) {
      sorted = sortByStyleThenAlphabetical(sorted);
    } else if (!trimmedSearch) {
      sorted = sortByPopularityThenAlphabetical(sorted);
    }
    return { filtered: sorted, isClosestSearchMatch: isClosestMatch };
  }, [
    isViewingItems,
    scopedEnriched,
    enriched,
    search,
    brandFilter,
    categoryFilter,
    fitCutFilter,
    statusFilter,
    sortBy,
    profile,
  ]);

  const clearToCategoryHub = () => {
    triggerHaptic('tap');
    runViewTransition(() => {
      setSearch('');
      setBrandFilter('');
      setCategoryFilter('');
      setFitCutFilter('');
      setStatusFilter('');
      setSortBy('popular');
      setVisibleCount(12);
    });
  };

  const visibleItems = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);
  const hasMoreItems = filtered.length > visibleCount;

  const activeViewTitle = categoryFilter
    ? GROUP_META[categoryFilter].displayTitle
    : brandFilter
      ? brandFilter
      : search.trim()
        ? `Results for "${search.trim()}"`
        : 'Filtered pieces';

  const activeCategoryGuidance = useMemo(
    () => (categoryFilter && profile ? getCategoryStyleGuidance(categoryFilter, profile) : null),
    [categoryFilter, profile]
  );

  const departmentLabel =
    departmentScope === 'Men'
      ? "Men's"
      : departmentScope === 'Women'
        ? "Women's"
        : 'All';

  return (
    <section id="catalog" className="border-t border-[#23232c] bg-[#09090b] py-16">
      <div className="mx-auto max-w-6xl px-6">
        {/* Top Row: Heading + Department Toggle */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {isViewingItems ? (
              <button
                type="button"
                onClick={clearToCategoryHub}
                className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#60a5fa] transition-colors hover:text-[#93c5fd]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to all categories</span>
              </button>
            ) : (
              <p className="text-xs font-semibold tracking-[0.16em] text-[#60a5fa] uppercase">
                Verified Catalog
              </p>
            )}
            <h2 className="mt-1.5 font-display text-[1.95rem] font-semibold leading-[1.1] tracking-[-0.025em] text-[#ffffff] sm:text-[2.4rem]">
              {isViewingItems ? activeViewTitle : `Shop ${departmentLabel.toLowerCase()} by category`}
            </h2>
            <p className="mt-2 text-[14.5px] text-[#a1a1aa] tabular-nums">
              {isViewingItems
                ? `${filtered.length} piece${filtered.length === 1 ? '' : 's'} in ${departmentLabel.toLowerCase()} collection`
                : `Select a category or label below — ${scopedEnriched.length} verified pieces across ${availableBrands.length} brands.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onChangeDisplayCurrency && (
              <select
                aria-label="Select currency"
                value={displayCurrency}
                onChange={(e) => {
                  triggerHaptic('tap');
                  onChangeDisplayCurrency(e.target.value as DisplayCurrencyCode);
                }}
                className="h-[38px] cursor-pointer rounded-lg border border-[#23232c] bg-[#121217] px-3 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa]/60 focus:border-[#60a5fa] focus:outline-none"
              >
                {DISPLAY_CURRENCY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-lg border border-[#23232c] bg-[#121217] p-1 text-xs">
              {(
                [
                  { id: 'Men', label: "Men's" },
                  { id: 'Women', label: "Women's" },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    runViewTransition(() => {
                      setDepartmentScope(tab.id);
                      setBrandFilter('');
                      setCategoryFilter('');
                    });
                  }}
                  className={`whitespace-nowrap rounded-md px-4 py-1.5 font-medium transition-colors ${
                    departmentScope === tab.id
                      ? 'bg-[#ffffff] text-[#09090b]'
                      : 'text-[#a1a1aa] hover:text-[#ffffff]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Compact Active Fit Profile Strip */}
        <div className="mt-6 flex flex-col gap-2.5 rounded-xl border border-[#23232c] bg-[#121217] px-5 py-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {hasProfileMeasurements && profile ? (
              <>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[#a1a1aa]">
                  <Ruler className="h-4 w-4 text-[#60a5fa]" />
                  <span className="font-semibold text-[#ffffff]">
                    {profile.name || 'My Fit'}
                    {isSessionOnlyProfile ? ' (Session)' : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#f5f5f7] tabular-nums">
                    {profile.chest_cm ? `Chest ${profile.chest_cm}` : null}
                    {profile.chest_cm && profile.waist_cm ? ' / ' : null}
                    {profile.waist_cm ? `Waist ${profile.waist_cm}` : null}
                    {(profile.chest_cm || profile.waist_cm) && profile.hips_cm ? ' / ' : null}
                    {profile.hips_cm ? `Hips ${profile.hips_cm} cm` : null}
                  </span>
                  <span className="capitalize text-[#7e7e8c]">({profile.preference})</span>
                </div>
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="inline-flex items-center gap-1 font-medium text-[#f5f5f7] underline decoration-[#343442] underline-offset-4 hover:decoration-[#60a5fa]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{profiles.length > 1 ? 'Profiles' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAiScan}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#ffffff] px-3.5 py-1.5 font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#2563eb]" />
                    <span>Rescan</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-[#a1a1aa]">
                  <Ruler className="h-4 w-4 shrink-0 text-[#60a5fa]" />
                  <span>
                    Scan one photo or enter your measurements to unlock your exact size on every piece.
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenAiScan}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#ffffff] px-4 py-1.5 font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#2563eb]" />
                    <span>AI Fit Scan</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenProfile}
                    className="shrink-0 rounded-lg border border-[#2c2c38] bg-[#181820] px-3.5 py-1.5 font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa]/60"
                  >
                    Enter manually
                  </button>
                </div>
              </>
            )}
          </div>

          {profiles.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[#23232c] pt-2.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7e7e8c]">
                <Users className="h-3.5 w-3.5" />
                <span>Switch:</span>
              </span>
              {profiles.map((p) => {
                const isCurrent = !isSessionOnlyProfile && profile?.profile_id === p.profile_id;
                return (
                  <button
                    key={p.profile_id}
                    type="button"
                    onClick={() => onSelectProfile(p.profile_id)}
                    className={`rounded-md border px-3 py-1 text-[11px] font-medium transition-colors ${
                      isCurrent
                        ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                        : 'border-[#2c2c38] bg-[#181820] text-[#f5f5f7] hover:border-[#60a5fa]'
                    }`}
                  >
                    {p.name || 'My Fit'}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Clean Search Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7e7e8c]" />
            <input
              type="text"
              aria-label="Search clothes, fits, or brands"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Describe anything — e.g. “sleeveless woman top”, “baggy denim jorts”, “white fox hoodie”, “summer dress”…"
              className="h-11 w-full rounded-lg border border-[#23232c] bg-[#121217] pl-11 pr-10 text-sm text-[#f5f5f7] placeholder:text-[#7e7e8c] focus:border-[#60a5fa] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7e7e8c] hover:text-[#ffffff]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {isViewingItems && (
            <>
              <select
                aria-label="Filter by brand"
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="h-11 rounded-lg border border-[#23232c] bg-[#121217] px-3.5 text-sm text-[#f5f5f7] focus:border-[#60a5fa] focus:outline-none"
              >
                <option value="">All brands</option>
                {availableBrands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by fit cut"
                value={fitCutFilter}
                onChange={(e) => setFitCutFilter(e.target.value as FitCutFilter)}
                className="h-11 rounded-lg border border-[#23232c] bg-[#121217] px-3.5 text-sm text-[#f5f5f7] focus:border-[#60a5fa] focus:outline-none"
              >
                <option value="">All fits</option>
                <option value="slim">Slim &amp; Fitted</option>
                <option value="regular">Regular &amp; Tailored</option>
                <option value="relaxed">Relaxed &amp; Oversized</option>
              </select>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'popular' | 'recommended' | 'az' | 'low' | 'high' | 'brand'
                  )
                }
                className="h-11 rounded-lg border border-[#23232c] bg-[#121217] px-3.5 text-sm text-[#f5f5f7] focus:border-[#60a5fa] focus:outline-none"
              >
                <option value="popular">Most popular brands</option>
                {profile && <option value="recommended">Best fitting styles</option>}
                <option value="az">Alphabetical: A–Z</option>
                <option value="low">Price: low to high</option>
                <option value="high">Price: high to low</option>
                <option value="brand">Brand: A–Z</option>
              </select>
            </>
          )}
        </div>

        {/* LEVEL 1: FOUR CLEAN CATEGORY OPTIONS */}
        {!isViewingItems ? (
          <div className="mt-8 space-y-11">
            <div
              className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${
                categorySummaries.length >= 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
              }`}
            >
              {categorySummaries.map((cat) => (
                <div
                  key={cat.group}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    triggerHaptic('tap');
                    runViewTransition(() => setCategoryFilter(cat.group));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      triggerHaptic('tap');
                      runViewTransition(() => setCategoryFilter(cat.group));
                    }
                  }}
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[#23232c] bg-[#121217] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#60a5fa]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#181820]">
                    <img
                      src={cat.coverImage}
                      alt={cat.displayTitle}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090b]/85 via-[#09090b]/25 to-transparent" />
                    <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-2 text-[#ffffff]">
                      <div>
                        <h3 className="font-display text-xl font-semibold leading-tight text-[#ffffff]">
                          {cat.displayTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#d4d4dc] tabular-nums">
                          {cat.count} pieces · {cat.brandCount} brands
                        </p>
                      </div>
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#ffffff] text-[#09090b] transition-transform group-hover:translate-x-0.5">
                        <ArrowRight className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                  <div className="px-5 py-3.5 text-xs text-[#a1a1aa]">{cat.subtitle}</div>
                </div>
              ))}
            </div>

            {/* Quick Brand Directory */}
            <div className="border-t border-[#23232c] pt-8">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-xl font-semibold text-[#ffffff]">
                  Or jump straight to a brand
                </h3>
                <span className="text-xs text-[#7e7e8c] tabular-nums">
                  {availableBrands.length} brands
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {availableBrands.map((brandName) => (
                  <button
                    key={brandName}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      runViewTransition(() => setBrandFilter(brandName));
                    }}
                    className="whitespace-nowrap rounded-lg border border-[#23232c] bg-[#121217] px-3.5 py-2 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa] hover:bg-[#191920] hover:text-[#ffffff]"
                  >
                    {brandName}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* LEVEL 2: FOCUSED CATEGORY / BRAND / SEARCH VIEW */
          <div className="mt-6">
            {/* Quick Category Switcher Row */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#23232c] pb-4">
              {orderedGroups.map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    runViewTransition(() =>
                      setCategoryFilter(categoryFilter === group ? '' : group)
                    );
                  }}
                  className={`whitespace-nowrap rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    categoryFilter === group
                      ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                      : 'border-[#23232c] bg-[#121217] text-[#a1a1aa] hover:border-[#60a5fa]/60 hover:text-[#ffffff]'
                  }`}
                >
                  {GROUP_META[group].displayTitle}
                </button>
              ))}
              <button
                type="button"
                onClick={clearToCategoryHub}
                className="ml-auto text-xs font-medium text-[#60a5fa] underline underline-offset-4 hover:text-[#93c5fd]"
              >
                Reset
              </button>
            </div>

            {activeCategoryGuidance && sortBy === 'recommended' && !search.trim() && (
              <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-[#23232c] bg-[#121217] px-4 py-2.5 text-xs text-[#a1a1aa]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                <span>
                  Ordered for your{' '}
                  <strong className="font-semibold text-[#f5f5f7]">
                    {getBuildDisplayLabel(profile)}
                  </strong>
                  {' — '}popular {activeCategoryGuidance.recommendedTypes[0].toLowerCase()} &amp; flattering cuts first, then A–Z.
                </span>
              </div>
            )}

            {filtered.length === 0 ? (
              <div className="mt-8 rounded-xl border border-[#23232c] bg-[#121217] px-6 py-14 text-center">
                <SlidersHorizontal className="mx-auto h-6 w-6 text-[#7e7e8c]" />
                <p className="mt-3 text-sm font-medium text-[#ffffff]">
                  No pieces match your current filters.
                </p>
                <p className="mt-1 text-xs text-[#a1a1aa]">
                  Try another keyword, brand, or fit cut.
                </p>
                <button
                  type="button"
                  onClick={clearToCategoryHub}
                  className="mt-4 rounded-lg border border-[#2c2c38] bg-[#181820] px-5 py-2 text-xs font-medium text-[#f5f5f7] hover:border-[#60a5fa]"
                >
                  Back to categories
                </button>
              </div>
            ) : (
              <>
                {isClosestSearchMatch && search.trim() && (
                  <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-[#2c2c38] bg-[#121217] px-4 py-2.5 text-xs text-[#a1a1aa]">
                    <span>
                      Showing the closest styles matching{' '}
                      <span className="font-medium text-[#f5f5f7]">&ldquo;{search.trim()}&rdquo;</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="shrink-0 font-medium text-[#60a5fa] hover:text-[#93c5fd]"
                    >
                      Clear
                    </button>
                  </div>
                )}
                <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {visibleItems.map(({ product, brandName, resolved, bodyMatch }) => {
                    const isSaved = savedSet.has(product.product_id);
                    const safeUrl = sanitizeRetailerUrl(product.product_url);
                    const fitEval =
                      hasProfileMeasurements && bodyMatch
                        ? evaluateGarmentFit(
                            product,
                            brandName,
                            bodyMatch,
                            profile,
                            dynamicBrandOffsets
                          )
                        : null;
                    const displayRecSize =
                      fitEval?.recommendedSize ?? bodyMatch?.recommended_size ?? null;
                    const recordedOutcome = feedbackBySku?.[product.product_id] ?? null;
                    const coverageLabel =
                      resolved.coverageType === 'product_garment'
                        ? 'Verified garment chart'
                        : resolved.coverageType === 'brand_chart'
                          ? 'Official brand chart'
                          : resolved.coverageType === 'guide_only'
                            ? 'Retailer guide only'
                            : 'No chart yet';

                    const availableColors = getAvailableColors(product);

                    return (
                      <article
                        key={product.product_id}
                        className="group flex flex-col overflow-hidden rounded-xl border border-[#23232c] bg-[#121217] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#3c3c4c]"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          aria-label={`View ${product.title} size chart and details`}
                          onClick={() => onSelectProduct(product)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectProduct(product);
                            }
                          }}
                          className="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#60a5fa]"
                        >
                          <ProductMedia
                            imageUrl={product.image_url}
                            colorImages={product.color_images}
                            title={product.title}
                            category={product.category}
                            fitLabel={product.fit_label}
                            fabric={product.fabric}
                            colors={product.colors}
                            availableColors={availableColors}
                            genderContext={product.gender_context}
                            selectedColor={selectedColors[product.product_id] ?? null}
                            onSelectColor={(color) => {
                              triggerHaptic('tap');
                              setSelectedColors((prev) => ({
                                ...prev,
                                [product.product_id]: color,
                              }));
                            }}
                          />
                        </div>

                        <div className="flex flex-1 flex-col p-5">
                          <div className="flex items-center justify-between gap-2 text-xs text-[#7e7e8c]">
                            <div className="flex min-w-0 items-center gap-1.5 truncate">
                              <span className="font-semibold text-[#f5f5f7]">{brandName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{product.category}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onToggleSave(product.product_id)}
                              aria-label={
                                isSaved
                                  ? `Remove ${product.title} from saved`
                                  : `Save ${product.title}`
                              }
                              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border transition-colors ${
                                isSaved
                                  ? 'border-[#ffffff] bg-[#ffffff] text-[#09090b]'
                                  : 'border-[#2c2c38] bg-[#181820] text-[#a1a1aa] hover:border-[#60a5fa] hover:text-[#ffffff]'
                              }`}
                            >
                              <Bookmark
                                className="h-3.5 w-3.5"
                                fill={isSaved ? 'currentColor' : 'none'}
                              />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="mt-2 text-left font-display text-[1.08rem] font-semibold leading-snug text-[#ffffff] transition-colors group-hover:text-[#60a5fa]"
                          >
                            {product.title}
                          </button>

                          <p className="mt-1 line-clamp-1 text-xs text-[#a1a1aa]">
                            {product.fit_label} · {cleanFabricText(product.fabric)}
                          </p>

                          <div className="mt-3">
                            <ColorSwatches
                              colors={availableColors}
                              selectedColor={selectedColors[product.product_id] ?? null}
                              onSelectColor={(color) => {
                                triggerHaptic('tap');
                                setSelectedColors((prev) => ({
                                  ...prev,
                                  [product.product_id]: color,
                                }));
                              }}
                              size="sm"
                              showLabel
                            />
                          </div>

                          <div className="mb-4 mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            {bodyMatch?.status === 'matched' && displayRecSize ? (
                              <>
                                <span className="font-medium text-[#d4d4dc]">
                                  Fit locked:{' '}
                                  <span className="font-mono font-semibold text-[#60a5fa] tabular-nums">
                                    {displayRecSize}
                                  </span>
                                </span>
                                {fitEval && (
                                  <span className="font-mono text-[11px] text-[#9c9cab] tabular-nums">
                                    {fitEval.confidenceScore}%
                                    {fitEval.compactEaseCue ? ` · ${fitEval.compactEaseCue}` : ''}
                                  </span>
                                )}
                              </>
                            ) : bodyMatch?.status === 'abstained' ? (
                              <span className="font-medium text-[#fbbf24]">Check fit details</span>
                            ) : (
                              <span className="text-[#7e7e8c]">{coverageLabel}</span>
                            )}
                          </div>

                          <div className="mt-auto flex items-center justify-between border-t border-[#1f1f27] pt-3.5">
                            <span className="font-mono text-sm font-medium text-[#ffffff] tabular-nums">
                              {formatProductPrice(
                                product.price,
                                product.currency,
                                'Check retailer',
                                displayCurrency
                              )}
                            </span>
                            <div className="flex items-center gap-3.5 text-xs font-medium">
                              <button
                                type="button"
                                onClick={() => onSelectProduct(product)}
                                className="text-[#a1a1aa] underline decoration-[#343442] underline-offset-4 hover:text-[#ffffff] hover:decoration-[#ffffff]"
                              >
                                Fit &amp; details
                              </button>
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#60a5fa] hover:text-[#93c5fd]"
                                >
                                  <span>Shop</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>

                          {onSubmitFitFeedback && (
                            <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-[#1b1b22] pt-2.5">
                              {(
                                [
                                  { id: 'fits_small', label: 'Fits Small' },
                                  { id: 'perfect_fit', label: 'Perfect Fit' },
                                  { id: 'fits_large', label: 'Fits Large' },
                                  { id: 'returned', label: 'Returned' },
                                ] as const
                              ).map((opt) => {
                                const isActive = recordedOutcome === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic('lock');
                                      onSubmitFitFeedback({
                                        product,
                                        brandName,
                                        sizeSelected: displayRecSize ?? 'Unknown',
                                        outcome: opt.id,
                                      });
                                    }}
                                    className={`flex-1 whitespace-nowrap rounded px-1.5 py-1 text-[10px] font-medium transition-colors ${
                                      isActive
                                        ? opt.id === 'perfect_fit'
                                          ? 'bg-[#34d399]/18 text-[#34d399]'
                                          : opt.id === 'returned'
                                            ? 'bg-[#f87171]/18 text-[#fca5a5]'
                                            : 'bg-[#fbbf24]/18 text-[#fcd34d]'
                                        : 'bg-[#17171f] text-[#8d8d9c] hover:bg-[#22222e] hover:text-[#f5f5f7]'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Pagination */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#23232c] pt-5 text-xs text-[#a1a1aa]">
                  <span className="tabular-nums">
                    Showing <strong className="font-semibold text-[#ffffff]">{visibleItems.length}</strong> of{' '}
                    <strong className="font-semibold text-[#ffffff]">{filtered.length}</strong> pieces
                  </span>
                  {hasMoreItems && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 12)}
                      className="rounded-lg bg-[#ffffff] px-5 py-2 font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
                    >
                      Load {Math.min(12, filtered.length - visibleCount)} more
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

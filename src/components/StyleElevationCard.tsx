import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  buildLocalStyleElevation,
  generateStyleElevation,
  type StyleElevationResult,
  type StyleOccasion,
  type StyleVibe,
} from '../lib/aiStylist';
import type { DynamicBrandOffsetState } from '../lib/brandCalibration';
import { triggerHaptic } from '../lib/microInteractions';
import type { FitProfile } from '../types/fitnote';

interface StyleElevationCardProps {
  profile: FitProfile | null;
  dynamicBrandOffsets?: DynamicBrandOffsetState;
  compact?: boolean;
  embedded?: boolean;
  onOpenAiScan?: () => void;
  onShopPiece?: (query: string) => void;
}

const VIBE_OPTIONS: Array<{ value: StyleVibe; label: string }> = [
  { value: 'minimalist', label: 'Minimal' },
  { value: 'streetwear', label: 'Street' },
  { value: 'smart-casual', label: 'Smart Casual' },
  { value: 'old-money', label: 'Classic' },
  { value: 'athletic', label: 'Sporty' },
];

const OCCASION_OPTIONS: Array<{ value: StyleOccasion; label: string }> = [
  { value: 'everyday', label: 'Everyday' },
  { value: 'date', label: 'Date Night' },
  { value: 'office', label: 'Work' },
  { value: 'event', label: 'Event' },
  { value: 'gym', label: 'Gym' },
];

const SAVED_LOOKS_KEY = 'aptum_saved_style_looks_v1';

interface SavedLook {
  id: string;
  title: string;
  styleVibe: StyleVibe;
  occasion: StyleOccasion;
  top: string;
  bottom: string;
  layerOrShoe: string;
}

function loadSavedLooks(): SavedLook[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_LOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

function getColorPairingTip(colorName: string, paletteNames: string[]): string {
  const name = colorName.toLowerCase();
  const others = paletteNames.filter((n) => n.toLowerCase() !== name);
  const pick1 = others[0] ?? 'Black';
  const pick2 = others[1] ?? 'Cream';
  if (name.includes('black') || name.includes('charcoal')) {
    return `Easy base color — pairs with ${pick1} or ${pick2}.`;
  }
  if (name.includes('cream') || name.includes('white') || name.includes('ivory') || name.includes('stone')) {
    return `Brightens any outfit — wear with ${pick1} bottoms.`;
  }
  if (name.includes('navy') || name.includes('slate') || name.includes('grey')) {
    return `Clean neutral — looks sharp next to ${pick1} or ${pick2}.`;
  }
  return `Great accent — keep it balanced with ${pick1} or ${pick2}.`;
}

function toShopQuery(itemName: string): string {
  return itemName
    .replace(/\([^)]*\)/g, '')
    .replace(/\/.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function StyleElevationCard({
  profile,
  dynamicBrandOffsets,
  compact = false,
  embedded = false,
  onOpenAiScan,
  onShopPiece,
}: StyleElevationCardProps) {
  const [isOpen, setIsOpen] = useState(embedded);
  const [styleVibe, setStyleVibe] = useState<StyleVibe | ''>('');
  const [occasion, setOccasion] = useState<StyleOccasion | ''>('');
  const [aiResult, setAiResult] = useState<StyleElevationResult | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [selectedColorName, setSelectedColorName] = useState<string>('');
  const [savedLooks, setSavedLooks] = useState<SavedLook[]>(() => loadSavedLooks());
  const aiReqIdRef = useRef(0);

  const effectiveProfile: FitProfile = useMemo(
    () =>
      profile ?? {
        profile_id: 'preview_style_lock',
        name: 'Sample Fit',
        department: 'Men',
        chest_cm: 96,
        waist_cm: 80,
        hips_cm: 95,
        inseam_cm: 79,
        height_cm: 176,
        shoulder_width_cm: 45,
        bicep_cm: 32,
        torso_length_cm: 52,
        preference: 'regular',
        updated_at: '',
        local_only_consent: true,
      },
    [profile]
  );

  // Instant 0 ms local recommendation once user picks BOTH Style and Occasion
  const instantResult = useMemo<StyleElevationResult | null>(() => {
    if (!styleVibe || !occasion) return null;
    return buildLocalStyleElevation(
      effectiveProfile,
      { styleVibe, occasion },
      dynamicBrandOffsets
    );
  }, [effectiveProfile, styleVibe, occasion, dynamicBrandOffsets]);

  useEffect(() => {
    aiReqIdRef.current += 1;
    setLoadingAi(false);
    setAiResult(null);
    setSelectedColorName('');
  }, [styleVibe, occasion, effectiveProfile.profile_id, effectiveProfile.updated_at]);

  const activeResult = aiResult ?? instantResult;

  const currentLookId = styleVibe && occasion ? `${styleVibe}:${occasion}` : '';
  const isCurrentLookSaved = Boolean(
    currentLookId && savedLooks.some((look) => look.id === currentLookId)
  );

  const handleToggleSaveLook = () => {
    if (!activeResult || !styleVibe || !occasion || !currentLookId) return;
    triggerHaptic('tap');
    setSavedLooks((prev) => {
      const exists = prev.some((l) => l.id === currentLookId);
      const next = exists
        ? prev.filter((l) => l.id !== currentLookId)
        : [
            {
              id: currentLookId,
              title: activeResult.elevateFormula.title,
              styleVibe,
              occasion,
              top: activeResult.elevateFormula.top,
              bottom: activeResult.elevateFormula.bottom,
              layerOrShoe: activeResult.elevateFormula.layerOrShoe,
            },
            ...prev,
          ].slice(0, 6);
      try {
        window.localStorage.setItem(SAVED_LOOKS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const handleRefreshWithAi = async () => {
    if (!styleVibe || !occasion) return;
    const reqId = ++aiReqIdRef.current;
    triggerHaptic('tap');
    setLoadingAi(true);
    try {
      const res = await generateStyleElevation(
        effectiveProfile,
        { styleVibe, occasion },
        dynamicBrandOffsets
      );
      if (aiReqIdRef.current === reqId) {
        setAiResult(res);
        triggerHaptic('lock');
      }
    } finally {
      if (aiReqIdRef.current === reqId) {
        setLoadingAi(false);
      }
    }
  };

  const handleResetChoices = () => {
    triggerHaptic('tap');
    setStyleVibe('');
    setOccasion('');
    setAiResult(null);
    setSelectedColorName('');
  };

  const paletteNames = activeResult?.colorPalette.map((c) => c.name) ?? [];
  const activeColorTip =
    selectedColorName && activeResult
      ? getColorPairingTip(selectedColorName, paletteNames)
      : '';

  const showBody = embedded || isOpen;

  return (
    <div
      className={
        embedded
          ? 'text-[#f5f5f7]'
          : 'overflow-hidden rounded-2xl border border-[#23232c] bg-[#111116] text-[#f5f5f7]'
      }
    >
      {/* Collapsed-by-default Dropdown Trigger */}
      {!embedded && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            setIsOpen((prev) => !prev);
          }}
          aria-expanded={isOpen}
          className={`flex w-full items-center justify-between gap-4 text-left transition-colors hover:bg-[#16161e] ${
            compact ? 'px-4 py-3.5' : 'px-6 py-4.5'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-[#60a5fa]" />
              <span
                className={`font-display font-semibold tracking-[-0.015em] text-white ${
                  compact ? 'text-base' : 'text-lg'
                }`}
              >
                Elevate Your Style
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#9ca3af]">
              Quick outfit ideas &amp; colors matched to your shape.
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#9ca3af] transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-white' : ''
            }`}
          />
        </button>
      )}

      {/* Expanded Interactive Content — Neutral Unselected Default */}
      {showBody && (
        <div
          className={
            embedded
              ? 'space-y-4 p-4'
              : `border-t border-[#23232c] ${compact ? 'space-y-4 p-4' : 'space-y-5 p-6'}`
          }
        >
          {!profile && !compact && (
            <p className="text-xs text-[#9ca3af]">
              Using average proportions.{' '}
              {onOpenAiScan && (
                <button
                  type="button"
                  onClick={onOpenAiScan}
                  className="font-semibold text-[#60a5fa] underline underline-offset-2 hover:text-white"
                >
                  Run AI Fit Scan
                </button>
              )}{' '}
              for suggestions tuned to your exact frame.
            </p>
          )}

          {/* Step 1: Style Tap Tiles */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">1. Pick your style</span>
              {(styleVibe || occasion) && (
                <button
                  type="button"
                  onClick={handleResetChoices}
                  className="text-[11px] text-[#9ca3af] underline underline-offset-2 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {VIBE_OPTIONS.map((v) => {
                const selected = styleVibe === v.value;
                return (
                  <button
                    key={v.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      triggerHaptic('tap');
                      setStyleVibe((prev) => (prev === v.value ? '' : v.value));
                    }}
                    className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-all ${
                      selected
                        ? 'border-white bg-white text-[#09090b]'
                        : 'border-[#272732] bg-[#09090b] text-[#d4d4dc] hover:border-[#60a5fa]/60 hover:text-white'
                    }`}
                  >
                    {v.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Occasion Tap Tiles */}
          <div>
            <span className="text-xs font-semibold text-white">2. Where are you going?</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {OCCASION_OPTIONS.map((o) => {
                const selected = occasion === o.value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      triggerHaptic('tap');
                      setOccasion((prev) => (prev === o.value ? '' : o.value));
                    }}
                    className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-all ${
                      selected
                        ? 'border-[#3b82f6] bg-[#3b82f6]/20 text-white'
                        : 'border-[#272732] bg-[#09090b] text-[#d4d4dc] hover:border-[#60a5fa]/60 hover:text-white'
                    }`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Looks Quick Strip (Only shown if user saved any) */}
          {savedLooks.length > 0 && !activeResult && (
            <div className="rounded-xl border border-[#23232c] bg-[#0c0c11] p-3.5">
              <div className="text-[11px] font-medium text-[#9ca3af]">Saved looks</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {savedLooks.map((look) => (
                  <button
                    key={look.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setStyleVibe(look.styleVibe);
                      setOccasion(look.occasion);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#272732] bg-[#121218] px-3 py-1.5 text-xs text-[#e4e4ec] transition-colors hover:border-[#60a5fa]"
                  >
                    <Bookmark className="h-3 w-3 text-[#60a5fa]" />
                    <span>{look.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!activeResult && (
            <p className="text-xs text-[#7e7e8c]">
              {!styleVibe && !occasion
                ? 'Choose a style and occasion above to see your instant outfit.'
                : !styleVibe
                  ? 'Now pick a style to finish your look.'
                  : 'Now pick where you are going to finish your look.'}
            </p>
          )}

          {/* Instant Clean Outfit Result */}
          {activeResult && (
            <div className="space-y-4 border-t border-[#23232c] pt-4">
              {/* Header Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-semibold text-white">
                    {activeResult.elevateFormula.title}
                  </h4>
                  <p className="mt-0.5 text-xs text-[#9ca3af]">{activeResult.headline}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleSaveLook}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      isCurrentLookSaved
                        ? 'border-[#60a5fa]/60 bg-[#3b82f6]/15 text-[#93c5fd]'
                        : 'border-[#272732] bg-[#09090b] text-[#d4d4dc] hover:border-[#60a5fa]'
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    <span>{isCurrentLookSaved ? 'Saved' : 'Save look'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleRefreshWithAi()}
                    disabled={loadingAi}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7] disabled:opacity-50"
                  >
                    {loadingAi ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Refreshing…</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-3 w-3" />
                        <span>{aiResult?.source === 'gemini_ai' ? 'New AI idea' : 'AI twist'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Clean 3-Piece Outfit Grid with One-Tap Shop */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {(
                  [
                    { label: 'Top', value: activeResult.elevateFormula.top, why: activeResult.bestPieces[0]?.why },
                    { label: 'Bottom', value: activeResult.elevateFormula.bottom, why: activeResult.bestPieces[1]?.why },
                    { label: 'Finish', value: activeResult.elevateFormula.layerOrShoe, why: activeResult.bestPieces[2]?.why },
                  ] as const
                ).map((slot) => (
                  <div
                    key={slot.label}
                    className="flex flex-col justify-between rounded-xl border border-[#23232c] bg-[#0b0b10] p-3.5"
                  >
                    <div>
                      <span className="text-[10px] font-semibold tracking-wider text-[#60a5fa] uppercase">
                        {slot.label}
                      </span>
                      <div className="mt-1 text-sm font-semibold text-white">{slot.value}</div>
                      {slot.why && (
                        <p className="mt-1 text-xs leading-relaxed text-[#9ca3af]">{slot.why}</p>
                      )}
                    </div>
                    {onShopPiece && slot.label !== 'Finish' && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onShopPiece(toShopQuery(slot.value));
                        }}
                        className="mt-3 inline-flex w-fit items-center gap-1 text-[11px] font-medium text-[#93c5fd] transition-colors hover:text-white"
                      >
                        <span>Shop similar</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Short Styling Tip */}
              <p className="text-xs leading-relaxed text-[#cbd5e1]">
                <span className="font-semibold text-white">Quick tip:</span>{' '}
                {activeResult.elevateFormula.stylingTip}
              </p>

              {/* Interactive Color Swatches (Tap to see simple pairing idea) */}
              <div className="rounded-xl border border-[#23232c] bg-[#0b0b10] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Easy colors for this look</span>
                  <span className="text-[11px] text-[#7e7e8c]">Tap a color for a pairing tip</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeResult.colorPalette.map((swatch) => {
                    const isPicked = selectedColorName === swatch.name;
                    return (
                      <button
                        key={`${swatch.name}-${swatch.hex}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          setSelectedColorName((prev) => (prev === swatch.name ? '' : swatch.name));
                        }}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-all ${
                          isPicked
                            ? 'border-[#60a5fa] bg-[#3b82f6]/15 text-white'
                            : 'border-[#23232c] bg-[#121218] text-[#e4e4ec] hover:border-[#60a5fa]/60'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-white/20"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <span>{swatch.name}</span>
                      </button>
                    );
                  })}
                </div>
                {activeColorTip && (
                  <p className="mt-2.5 text-xs text-[#93c5fd]">{activeColorTip}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { createFounderSeedDataset } from '../data/fitnoteSeedDataset';
import type {
  DisplayCurrencyCode,
  FitNoteDataset,
  FitOutcomeLedgerEntry,
  FitProfile,
} from '../types/fitnote';

const DATASET_KEY = 'aptum_v7_unbranded_studio_779';
const PREV_DATASET_KEYS = [
  'aptum_v6_global_verified_779',
  'aptum_v6_global_verified_752',
  'aptum_v5_live_verified_pdps',
  'aptum_v4_dataset_362_verified',
  'aptum_v3_dataset_236_verified',
  'aptum_v2_dataset_150_verified',
  'aptum_v1_dataset_100_verified',
  'onefit_v4_dataset_100_verified',
  'fitnote_v3_dataset_sg50',
  'fitnote_v3_dataset_real_1',
];
const LEGACY_PROFILE_KEY = 'fitnote_v3_profile';
const PREV_PROFILES_KEY = 'onefit_v4_profiles';
const PREV_ACTIVE_PROFILE_ID_KEY = 'onefit_v4_active_profile_id';
const PROFILES_KEY = 'aptum_v1_profiles';
const ACTIVE_PROFILE_ID_KEY = 'aptum_v1_active_profile_id';
const SAVED_KEY = 'fitnote_v3_saved_ids';
const DISPLAY_CURRENCY_KEY = 'aptum_v1_display_currency';
const VALID_DISPLAY_CURRENCIES = new Set<DisplayCurrencyCode>(['SGD', 'USD', 'MYR', 'AUD']);
const FIT_FEEDBACK_LEDGER_KEY = 'aptum_v1_fit_feedback_ledger';
const MAX_LEDGER_ENTRIES = 500;

export function loadDataset(): FitNoteDataset {
  try {
    const raw = localStorage.getItem(DATASET_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FitNoteDataset;
      if (parsed && parsed.schema_version === '3.0.0' && Array.isArray(parsed.products)) {
        return parsed;
      }
    }
    // Preserve only local data-URL uploads from earlier datasets (never restore scraped external retailer URLs)
    const seed = createFounderSeedDataset();
    const photoMap = new Map<string, { url?: string; note?: string }>();
    for (const prevKey of PREV_DATASET_KEYS) {
      const prevRaw = localStorage.getItem(prevKey);
      if (!prevRaw) continue;
      const prev = JSON.parse(prevRaw) as FitNoteDataset;
      if (prev && Array.isArray(prev.products)) {
        for (const p of prev.products) {
          if (p.image_url && p.image_url.startsWith('data:image/') && !photoMap.has(p.product_id)) {
            photoMap.set(p.product_id, { url: p.image_url, note: p.image_source_note });
          }
        }
      }
    }
    if (photoMap.size > 0) {
      seed.products = seed.products.map((p) => {
        if (p.image_url) return p;
        const match = photoMap.get(p.product_id);
        return match ? { ...p, image_url: match.url, image_source_note: match.note } : p;
      });
    }
    return seed;
  } catch {
    // Fall back to clean founder seed dataset
  }
  return createFounderSeedDataset();
}

export function saveDataset(dataset: FitNoteDataset): void {
  try {
    localStorage.setItem(DATASET_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetDatasetToDemo(): FitNoteDataset {
  const seed = createFounderSeedDataset();
  saveDataset(seed);
  return seed;
}

export function loadFitProfiles(): FitProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY) ?? localStorage.getItem(PREV_PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is FitProfile =>
            Boolean(item && typeof item === 'object' && typeof item.profile_id === 'string')
        );
        if (!localStorage.getItem(PROFILES_KEY) && valid.length > 0) {
          saveFitProfiles(valid);
        }
        return valid;
      }
    }
    // Migrate legacy single profile seamlessly into multi-profile store
    const legacyRaw = localStorage.getItem(LEGACY_PROFILE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as FitProfile;
      if (legacy && typeof legacy.profile_id === 'string') {
        const migrated = [{ ...legacy, name: legacy.name?.trim() || 'My Fit' }];
        saveFitProfiles(migrated);
        saveActiveProfileId(migrated[0].profile_id);
        return migrated;
      }
    }
  } catch {
    return [];
  }
  return [];
}

export function saveFitProfiles(profiles: FitProfile[]): void {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore
  }
}

export function loadActiveProfileId(): string | null {
  try {
    const id =
      localStorage.getItem(ACTIVE_PROFILE_ID_KEY) ??
      localStorage.getItem(PREV_ACTIVE_PROFILE_ID_KEY);
    return id || null;
  } catch {
    return null;
  }
}

export function saveActiveProfileId(profileId: string | null): void {
  try {
    if (profileId) {
      localStorage.setItem(ACTIVE_PROFILE_ID_KEY, profileId);
    } else {
      localStorage.removeItem(ACTIVE_PROFILE_ID_KEY);
    }
  } catch {
    // Ignore
  }
}

export function loadFitProfile(): FitProfile | null {
  const profiles = loadFitProfiles();
  if (profiles.length === 0) return null;
  const activeId = loadActiveProfileId();
  if (activeId) {
    const match = profiles.find((p) => p.profile_id === activeId);
    if (match) return match;
  }
  return profiles[0] ?? null;
}

export function saveFitProfile(profile: FitProfile): void {
  const profiles = loadFitProfiles();
  const existingIdx = profiles.findIndex((p) => p.profile_id === profile.profile_id);
  const nextProfiles =
    existingIdx >= 0
      ? profiles.map((p, idx) => (idx === existingIdx ? profile : p))
      : [profile, ...profiles];
  saveFitProfiles(nextProfiles);
  saveActiveProfileId(profile.profile_id);
  try {
    localStorage.setItem(LEGACY_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore
  }
}

export function loadSavedIds(): string[] {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveSavedIds(ids: string[]): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(ids));
  } catch {
    // Ignore
  }
}

export function loadFitFeedbackLedger(): FitOutcomeLedgerEntry[] {
  try {
    const raw = localStorage.getItem(FIT_FEEDBACK_LEDGER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FitOutcomeLedgerEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.entry_id === 'string' &&
            typeof item.brand === 'string' &&
            typeof item.sku_id === 'string' &&
            typeof item.fit_outcome === 'string'
        )
    );
  } catch {
    return [];
  }
}

export function saveFitFeedbackLedger(entries: FitOutcomeLedgerEntry[]): void {
  try {
    localStorage.setItem(
      FIT_FEEDBACK_LEDGER_KEY,
      JSON.stringify(entries.slice(0, MAX_LEDGER_ENTRIES))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function appendFitFeedbackLedgerEntry(
  entry: Omit<FitOutcomeLedgerEntry, 'entry_id' | 'recorded_at'>
): FitOutcomeLedgerEntry[] {
  const fullEntry: FitOutcomeLedgerEntry = {
    entry_id: `fl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    // Explicitly persist anonymized cm vector only — never store names, emails, or photos
    measurement_lock: {
      chest_cm: entry.measurement_lock.chest_cm,
      waist_cm: entry.measurement_lock.waist_cm,
      hips_cm: entry.measurement_lock.hips_cm,
      inseam_cm: entry.measurement_lock.inseam_cm,
      height_cm: entry.measurement_lock.height_cm,
    },
    brand: entry.brand,
    sku_id: entry.sku_id,
    category: entry.category,
    size_selected: entry.size_selected,
    fit_outcome: entry.fit_outcome,
    recorded_at: new Date().toISOString(),
  };
  const existing = loadFitFeedbackLedger();
  const next = [fullEntry, ...existing].slice(0, MAX_LEDGER_ENTRIES);
  saveFitFeedbackLedger(next);
  return next;
}

export function clearFitFeedbackLedger(): void {
  try {
    localStorage.removeItem(FIT_FEEDBACK_LEDGER_KEY);
  } catch {
    // Ignore
  }
}

export function clearAllPersonalLocalData(): void {
  try {
    localStorage.removeItem(LEGACY_PROFILE_KEY);
    localStorage.removeItem(PREV_PROFILES_KEY);
    localStorage.removeItem(PREV_ACTIVE_PROFILE_ID_KEY);
    localStorage.removeItem(PROFILES_KEY);
    localStorage.removeItem(ACTIVE_PROFILE_ID_KEY);
    localStorage.removeItem(SAVED_KEY);
    localStorage.removeItem(FIT_FEEDBACK_LEDGER_KEY);
  } catch {
    // Ignore
  }
}

export function loadDisplayCurrency(): DisplayCurrencyCode {
  try {
    const raw = localStorage.getItem(DISPLAY_CURRENCY_KEY);
    if (raw && VALID_DISPLAY_CURRENCIES.has(raw as DisplayCurrencyCode)) {
      return raw as DisplayCurrencyCode;
    }
  } catch {
    // Ignore storage errors
  }
  return 'SGD';
}

export function saveDisplayCurrency(currency: DisplayCurrencyCode): void {
  try {
    localStorage.setItem(DISPLAY_CURRENCY_KEY, currency);
  } catch {
    // Ignore storage errors
  }
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

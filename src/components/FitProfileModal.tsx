import React, { useEffect, useState } from 'react';
import { Camera, Check, Plus, Trash2, Users, X } from 'lucide-react';
import type { FitPreference, FitProfile, ShopperDepartment } from '../types/fitnote';

interface FitProfileModalProps {
  open: boolean;
  activeProfile: FitProfile | null;
  profiles: FitProfile[];
  onClose: () => void;
  onSaveProfile: (profile: FitProfile, isNew: boolean) => void;
  onSelectProfile: (profileId: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onRemoveFitFeedback?: (profileId: string, feedbackId: string) => void;
  onDeleteAll: () => void;
  onSwitchToAiScan?: () => void;
}

export const FitProfileModal: React.FC<FitProfileModalProps> = ({
  open,
  activeProfile,
  profiles,
  onClose,
  onSaveProfile,
  onSelectProfile,
  onDeleteProfile,
  onRemoveFitFeedback,
  onDeleteAll,
  onSwitchToAiScan,
}) => {
  const [creatingNew, setCreatingNew] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [department, setDepartment] = useState<ShopperDepartment>('Women');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');
  const [inseam, setInseam] = useState('');
  const [preference, setPreference] = useState<FitPreference>('regular');
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');

  const formatForUnit = (cmVal: number | null | undefined, targetUnit: 'cm' | 'in'): string => {
    if (!cmVal) return '';
    if (targetUnit === 'in') return String(Math.round((cmVal / 2.54) * 10) / 10);
    return String(cmVal);
  };

  const hydrateFromProfile = (p: FitProfile | null, targetUnit: 'cm' | 'in' = 'cm') => {
    setEditingId(p?.profile_id ?? null);
    setName(p?.name ?? '');
    setDepartment(p?.department ?? 'Women');
    setChest(formatForUnit(p?.chest_cm, targetUnit));
    setWaist(formatForUnit(p?.waist_cm, targetUnit));
    setHips(formatForUnit(p?.hips_cm, targetUnit));
    setInseam(formatForUnit(p?.inseam_cm, targetUnit));
    setPreference(p?.preference ?? 'regular');
  };

  const handleToggleUnit = (nextUnit: 'cm' | 'in') => {
    if (nextUnit === unit) return;
    const convertField = (raw: string): string => {
      const n = Number.parseFloat(raw);
      if (!Number.isFinite(n) || n <= 0) return '';
      const converted = nextUnit === 'in' ? n / 2.54 : n * 2.54;
      return String(Math.round(converted * 10) / 10);
    };
    setChest((v) => convertField(v));
    setWaist((v) => convertField(v));
    setHips((v) => convertField(v));
    setInseam((v) => convertField(v));
    setUnit(nextUnit);
  };

  useEffect(() => {
    if (!open) return;
    setUnit('cm');
    setCreatingNew(profiles.length === 0);
    hydrateFromProfile(activeProfile, 'cm');
  }, [open, activeProfile, profiles.length]);

  if (!open) return null;

  const toCmNum = (v: string): number | null => {
    const n = Number.parseFloat(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return unit === 'in' ? Math.round(n * 2.54 * 10) / 10 : Math.round(n * 10) / 10;
  };

  const handleStartNewFriendProfile = () => {
    setCreatingNew(true);
    setEditingId(null);
    setName('');
    setDepartment('Women');
    setChest('');
    setWaist('');
    setHips('');
    setInseam('');
    setPreference('regular');
  };

  const handlePickExisting = (p: FitProfile) => {
    setCreatingNew(false);
    hydrateFromProfile(p, unit);
    onSelectProfile(p.profile_id);
  };

  const editingProfile =
    !creatingNew && editingId
      ? profiles.find((p) => p.profile_id === editingId) ?? activeProfile
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const isNew = creatingNew || !editingId;
    const targetId = isNew ? `local_${Date.now().toString(36)}` : editingId!;
    onSaveProfile(
      {
        profile_id: targetId,
        name: name.trim() || (profiles.length === 0 ? 'My Fit' : `Profile ${profiles.length + 1}`),
        department,
        chest_cm: toCmNum(chest),
        waist_cm: toCmNum(waist),
        hips_cm: toCmNum(hips),
        inseam_cm: toCmNum(inseam),
        preference,
        fit_feedback: isNew ? undefined : editingProfile?.fit_feedback,
        updated_at: new Date().toISOString(),
        local_only_consent: true,
      },
      isNew
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="fit-profile-title"
        onClick={(e) => e.stopPropagation()}
        className="relative my-auto w-full max-w-lg rounded-xl border border-[#23232c] bg-[#121217] p-6 text-[#f5f5f7] shadow-2xl sm:p-7"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close fit profile modal"
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-md text-[#a1a1aa] transition-colors hover:bg-[#1a1a22] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="font-mono text-xs font-medium uppercase tracking-[0.14em] text-[#60a5fa]">
          APTUM Profiles
        </p>
        <h2
          id="fit-profile-title"
          className="mt-1 font-display text-[1.65rem] font-semibold tracking-[-0.025em] text-white"
        >
          {profiles.length > 0 ? 'Manage Fit Profiles' : 'Create your Fit Profile'}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#a1a1aa]">
          Save profiles for yourself, friends, or family privately on this device. Switch anytime to see their exact sizes across all brands.
        </p>

        {/* Saved Profiles Switcher (Self, Friends, Family) */}
        {profiles.length > 0 && (
          <div className="mt-4 rounded-lg border border-[#23232c] bg-[#0e0e13] p-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#f5f5f7]">
                <Users className="h-3.5 w-3.5 text-[#60a5fa]" />
                <span>Saved profiles ({profiles.length})</span>
              </span>
              <button
                type="button"
                onClick={handleStartNewFriendProfile}
                className="inline-flex items-center gap-1 font-semibold text-[#60a5fa] transition-colors hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add friend / family</span>
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {profiles.map((p) => {
                const isSelected = !creatingNew && p.profile_id === editingId;
                return (
                  <div
                    key={p.profile_id}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? 'border-white bg-white text-[#09090b]'
                        : 'border-[#23232c] bg-[#16161d] text-[#f5f5f7] hover:border-[#3b82f6]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePickExisting(p)}
                      className="inline-flex items-center gap-1.5 font-semibold"
                    >
                      {isSelected && <Check className="h-3 w-3 text-[#2563eb]" />}
                      <span>{p.name || 'My Fit'}</span>
                      {p.department && (
                        <span
                          className={`text-[10px] font-normal ${
                            isSelected ? 'text-[#52525b]' : 'text-[#a1a1aa]'
                          }`}
                        >
                          · {p.department}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete profile ${p.name || 'My Fit'}`}
                      onClick={() => onDeleteProfile(p.profile_id)}
                      className={`ml-1 rounded p-0.5 transition-colors ${
                        isSelected
                          ? 'text-[#52525b] hover:text-[#dc2626]'
                          : 'text-[#71717a] hover:text-[#f87171]'
                      }`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {onSwitchToAiScan && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onSwitchToAiScan();
            }}
            className="mt-4 flex w-full items-center justify-between gap-2 rounded-lg border border-[#3b82f6]/35 bg-[#3b82f6]/10 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-[#60a5fa]"
          >
            <span className="font-medium text-[#e4e4e7]">
              Prefer 1 photo instead of a tape measure? Estimate with AI
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#60a5fa]">
              <Camera className="h-3.5 w-3.5" />
              <span>AI Fit Scan</span>
            </span>
          </button>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
            <span>
              {creatingNew ? 'New profile name (e.g. Me, Sarah, Marcus, Mom)' : 'Profile name'}
            </span>
            <input
              type="text"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={creatingNew ? 'e.g. Sarah (Friend)' : 'e.g. My Fit'}
              className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-sm font-normal text-white placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
            />
          </label>

          <div className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
            <span>Shopping department</span>
            <div className="grid grid-cols-3 gap-2">
              {(['Men', 'Women', 'Unisex'] as const).map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setDepartment(dept)}
                  className={`rounded-md border py-2 text-xs font-semibold transition-colors ${
                    department === dept
                      ? 'border-white bg-white text-[#09090b]'
                      : 'border-[#23232c] bg-[#16161d] text-[#d4d4d8] hover:border-[#3f3f4e] hover:text-white'
                  }`}
                >
                  {dept}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#e4e4e7]">Body measurements</span>
              <div className="inline-flex rounded-md border border-[#23232c] bg-[#0e0e13] p-0.5 text-[11px]">
                {(['cm', 'in'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => handleToggleUnit(u)}
                    className={`rounded px-2 py-0.5 font-mono font-semibold uppercase transition-colors ${
                      unit === u
                        ? 'bg-white text-[#09090b]'
                        : 'text-[#a1a1aa] hover:text-white'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
                <span>
                  {department === 'Men' ? `Chest (${unit})` : `Chest / Bust (${unit})`}
                </span>
                <input
                  type="number"
                  min={unit === 'in' ? 16 : 40}
                  max={unit === 'in' ? 72 : 180}
                  step={0.1}
                  value={chest}
                  onChange={(e) => setChest(e.target.value)}
                  placeholder={unit === 'in' ? 'e.g. 34' : 'e.g. 86'}
                  className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-normal text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
                <span>Waist ({unit})</span>
                <input
                  type="number"
                  min={unit === 'in' ? 16 : 40}
                  max={unit === 'in' ? 72 : 180}
                  step={0.1}
                  value={waist}
                  onChange={(e) => setWaist(e.target.value)}
                  placeholder={unit === 'in' ? 'e.g. 29' : 'e.g. 73'}
                  className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-normal text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
                <span>Hips ({unit})</span>
                <input
                  type="number"
                  min={unit === 'in' ? 16 : 40}
                  max={unit === 'in' ? 80 : 200}
                  step={0.1}
                  value={hips}
                  onChange={(e) => setHips(e.target.value)}
                  placeholder={unit === 'in' ? 'e.g. 32' : 'e.g. 81'}
                  className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-normal text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
                <span>Inseam ({unit})</span>
                <input
                  type="number"
                  min={unit === 'in' ? 16 : 40}
                  max={unit === 'in' ? 48 : 120}
                  step={0.1}
                  value={inseam}
                  onChange={(e) => setInseam(e.target.value)}
                  placeholder="Optional"
                  className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 font-mono text-sm font-normal text-white tabular-nums placeholder-[#52525b] focus:border-[#60a5fa] focus:outline-none"
                />
              </label>
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-[#e4e4e7]">
            <span>Preferred fit</span>
            <select
              value={preference}
              onChange={(e) => setPreference(e.target.value as FitPreference)}
              className="h-10 rounded-md border border-[#23232c] bg-[#0e0e13] px-3 text-sm font-normal text-white focus:border-[#60a5fa] focus:outline-none"
            >
              <option value="fitted">Fitted</option>
              <option value="regular">Regular</option>
              <option value="relaxed">Relaxed</option>
              <option value="oversized">Oversized</option>
            </select>
          </label>

          {/* Learned Try-On Calibration History */}
          {editingProfile?.fit_feedback && editingProfile.fit_feedback.length > 0 && (
            <div className="rounded-lg border border-[#3b82f6]/30 bg-[#3b82f6]/10 p-3">
              <p className="text-[11px] font-semibold text-white">
                APTUM AI Try-On Calibration ({editingProfile.fit_feedback.length})
              </p>
              <p className="mt-0.5 text-[11px] text-[#a1a1aa]">
                Synced automatically into future AI scans to sharpen brand triangulation.
              </p>
              <ul className="mt-2 space-y-1.5">
                {editingProfile.fit_feedback.map((entry) => (
                  <li
                    key={entry.feedback_id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#23232c] bg-[#0e0e13] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate text-[#e4e4e7]">
                      <strong className="font-semibold text-white">{entry.brand_name}</strong>{' '}
                      <span className="font-mono text-[#60a5fa]">{entry.size_label}</span> ·{' '}
                      <span className="font-medium text-[#a1a1aa]">
                        {entry.outcome === 'too_tight'
                          ? 'Too tight'
                          : entry.outcome === 'too_loose'
                            ? 'Too loose'
                            : 'Perfect fit'}
                      </span>
                    </span>
                    {onRemoveFitFeedback && (
                      <button
                        type="button"
                        aria-label={`Remove ${entry.brand_name} ${entry.size_label} feedback`}
                        onClick={() =>
                          onRemoveFitFeedback(editingProfile.profile_id, entry.feedback_id)
                        }
                        className="shrink-0 text-[#71717a] hover:text-[#f87171]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-3 border-t border-[#23232c] pt-4">
            <button
              type="button"
              onClick={() => {
                onDeleteAll();
                onClose();
              }}
              className="text-xs font-medium text-[#f87171] underline underline-offset-4 hover:text-[#fca5a5]"
            >
              Delete all local data
            </button>
            <button
              type="submit"
              className="rounded-md bg-white px-5 py-2.5 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
            >
              {creatingNew ? 'Save new profile' : 'Update profile'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

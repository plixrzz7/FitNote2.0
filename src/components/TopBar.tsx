import React from 'react';
import { Camera } from 'lucide-react';
import type { FitProfile } from '../types/fitnote';
import { AptumLogo } from './AptumLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  onNavigateSection: (sectionId: string) => void;
  savedCount: number;
  profile: FitProfile | null;
  profileCount: number;
  onOpenProfile: () => void;
  onOpenAiScan: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onNavigateSection,
  savedCount,
  profile,
  profileCount,
  onOpenProfile,
  onOpenAiScan,
}) => {
  const profileLabel = profile?.name
    ? profileCount > 1
      ? `${profile.name} (${profileCount})`
      : profile.name
    : profile?.chest_cm
      ? 'My Fit'
      : 'My Profile';

  return (
    <header className="sticky top-0 z-30 border-b border-[#23232c] bg-[#09090b]/88 text-[#f5f5f7] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-8 sm:px-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigateSection('top')}
          aria-label="APTUM Home"
          className="flex shrink-0 items-center text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa]"
        >
          <AptumLogo surface="dark" size="md" />
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-8 md:flex">
          <button
            type="button"
            onClick={() => onNavigateSection('catalog')}
            className="whitespace-nowrap shrink-0 text-[13.5px] font-medium text-[#f5f5f7] transition-colors hover:text-[#ffffff] hover:underline decoration-[#60a5fa]/60 underline-offset-4"
          >
            Categories
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('style-elevation')}
            className="whitespace-nowrap shrink-0 text-[13.5px] font-medium text-[#a1a1aa] transition-colors hover:text-[#ffffff] hover:underline decoration-[#60a5fa]/60 underline-offset-4"
          >
            AI Stylist
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="max-w-[140px] truncate whitespace-nowrap shrink-0 text-[13.5px] font-medium text-[#a1a1aa] transition-colors hover:text-[#ffffff] hover:underline decoration-[#60a5fa]/60 underline-offset-4"
          >
            {profileLabel}
          </button>
          <button
            type="button"
            onClick={() => onNavigateSection('saved')}
            className="whitespace-nowrap shrink-0 text-[13.5px] font-medium text-[#a1a1aa] transition-colors hover:text-[#ffffff] hover:underline decoration-[#60a5fa]/60 underline-offset-4 tabular-nums"
          >
            Saved{savedCount > 0 ? ` (${savedCount})` : ''}
          </button>
        </nav>

        {/* Zone 3: Quick Install + Primary Action */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onOpenAiScan}
            className="inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 rounded-lg bg-[#ffffff] px-2.5 py-2 text-xs font-semibold tracking-[0.01em] text-[#09090b] transition-colors hover:bg-[#e4e4e7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa] sm:gap-2 sm:px-4"
          >
            <Camera className="h-3.5 w-3.5 text-[#2563eb]" />
            <span>AI Fit Scan</span>
          </button>
        </div>
      </div>
    </header>
  );
};

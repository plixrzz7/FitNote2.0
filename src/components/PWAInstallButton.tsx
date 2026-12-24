import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'header';
}

export function PWAInstallButton({ variant = 'default' }: PWAInstallButtonProps) {
  const { canInstallNative, isIOSInstallable, isInstalled, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canInstallNative) {
      await promptInstall();
      return;
    }
    setShowIOSGuide(true);
  };

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#3b82f6]/45 bg-[#3b82f6]/12 px-2.5 py-2 text-xs font-semibold text-[#93c5fd] transition-colors hover:border-[#60a5fa] hover:bg-[#3b82f6]/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#60a5fa] sm:px-3"
        >
          <Download className="h-3.5 w-3.5 text-[#60a5fa]" />
          <span>Get App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#272732] bg-[#121217] px-3 py-1.5 text-xs font-medium text-[#d4d4dc] transition-colors hover:border-[#60a5fa]/60 hover:text-white"
        >
          <Download className="h-3.5 w-3.5 text-[#60a5fa]" />
          <span>Install Aptum App</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#272732] bg-[#0e0e13] p-5 text-[#f5f5f7] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png?v=3"
                  alt=""
                  aria-hidden="true"
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-lg border border-[#2c2c38] object-cover"
                />
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-[#60a5fa] uppercase">
                    Install Aptum
                  </p>
                  <h3 id="pwa-install-guide-title" className="mt-0.5 font-display text-lg font-semibold text-white">
                    Add to Home Screen
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="rounded-lg border border-[#272732] bg-[#16161d] p-1.5 text-[#a1a1aa] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOSInstallable ? (
              <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-[#cbd5e1]">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#60a5fa]">1.</span>
                  <span>
                    Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-[#60a5fa]" />{' '}
                    <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#60a5fa]">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-[#60a5fa]">3.</span>
                  <span>
                    Tap <strong className="text-white">Add</strong> to launch Aptum full-screen anytime while shopping.
                  </span>
                </li>
              </ol>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-[#cbd5e1]">
                Open Aptum directly in Chrome, Edge, or Safari and select{' '}
                <strong className="text-white">Install App</strong> or{' '}
                <strong className="text-white">Add to Home Screen</strong> from your browser menu to keep your Fit Passport one tap away in stores.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-xl bg-white py-2.5 text-xs font-semibold text-[#09090b] hover:bg-[#e5e7eb]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

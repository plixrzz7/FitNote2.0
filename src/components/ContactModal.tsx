import React, { useState } from 'react';
import { Mail, Copy, Check, X } from 'lucide-react';

interface ContactModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ContactModal: React.FC<ContactModalProps> = ({ open, onClose, onToast }) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const email = 'support@aptumsg.com';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      onToast('Copied support@aptumsg.com to clipboard');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onToast('Failed to copy email');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-fadeIn">
      <div 
        className="relative w-full max-w-md rounded-2xl border border-[#2b2b38] bg-[#12131c] p-6 text-[#f5f5f7] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#21212c]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#60a5fa]/10 border border-[#60a5fa]/30 text-[#60a5fa]">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-wide">Contact APTUM Support</h3>
              <p className="text-xs text-[#9a9aa8]">We typically respond within 24 hours</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9a9aa8] transition-colors hover:bg-[#21212c] hover:text-[#f5f5f7]"
            aria-label="Close contact modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="py-6 space-y-4">
          <p className="text-xs leading-relaxed text-[#c0c0cc]">
            For sizing assistance, partnership inquiries, brand integration requests, or data feedback, reach out to our team directly at:
          </p>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#2b2b38] bg-[#181822] p-3.5">
            <div className="flex items-center gap-2.5 truncate">
              <Mail className="h-4 w-4 text-[#60a5fa] shrink-0" />
              <span className="font-mono text-xs font-medium text-[#f5f5f7] select-all truncate">
                {email}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 rounded-lg bg-[#21212c] px-3 py-2 text-xs font-medium text-[#f5f5f7] transition-all hover:bg-[#2b2b38] hover:text-[#60a5fa] border border-[#343444] shrink-0 active:scale-95"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[#9a9aa8]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <a
              href={`mailto:${email}?subject=APTUM%20Support%20Enquiry`}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#60a5fa] px-4 py-2.5 text-xs font-semibold text-[#0a0b0e] transition-all hover:bg-[#93c5fd] shadow-lg shadow-[#60a5fa]/20 active:scale-[0.98]"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Open Mail App</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#343444] bg-[#1c1c28] px-4 py-2.5 text-xs font-semibold text-[#f5f5f7] transition-all hover:bg-[#252533] active:scale-[0.98]"
            >
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="border-t border-[#21212c] pt-4 text-center">
          <p className="text-[11px] text-[#7e7e8c]">
            APTUM · Singapore &amp; Global Operations · Secure Algorithmic Sizing
          </p>
        </div>
      </div>
    </div>
  );
};

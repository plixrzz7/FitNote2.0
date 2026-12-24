import React from 'react';
import { ShieldCheck, Scale, Compass, X } from 'lucide-react';

export type PolicyDocType = 'privacy' | 'terms' | 'methodology' | null;

interface PolicyModalProps {
  doc: PolicyDocType;
  onClose: () => void;
}

interface PolicySection {
  heading: string;
  body: string;
}

export const PolicyModal: React.FC<PolicyModalProps> = ({ doc, onClose }) => {
  if (!doc) return null;

  const docs: Record<
    Exclude<PolicyDocType, null>,
    {
      eyebrow: string;
      title: string;
      updated: string;
      icon: React.ReactNode;
      sections: PolicySection[];
    }
  > = {
    privacy: {
      eyebrow: 'Privacy & Data Protection · APTUM',
      title: 'APTUM Privacy Policy',
      updated: 'Effective December 2026 · Aligned with Singapore PDPA & Global Standards',
      icon: <ShieldCheck className="h-4 w-4 text-[#60a5fa]" />,
      sections: [
        {
          heading: '1. Zero-Retention AI Photo Processing',
          body: 'When you use APTUM AI Fit Scan, your photo(s) are compressed locally in your browser and transmitted over encrypted HTTPS solely to calculate your body measurements in centimetres. APTUM invokes the vision model with server-side storage disabled (zero retention)—your photos are analyzed in memory only, never saved to a database, never used to train third-party public models, never shared with clothing retailers, and immediately discarded once your measurements return.',
        },
        {
          heading: '2. Opt-In Fit Profiles, Friend Profiles & Fit Feedback',
          body: 'After every AI scan, APTUM explicitly asks whether you want to save your Fit Profile. If you choose "Browse without saving", your measurements live only in temporary browser memory for that visit. If you choose to save profiles for yourself, friends, or family—or log real-world fit feedback ("too tight / perfect / too loose")—those records are stored exclusively in your browser localStorage on your own device and are never transmitted to an external account server.',
        },
        {
          heading: '3. Full User Control: Export or Erase Anytime',
          body: 'You retain 100% ownership and control of your personal fit records. You can switch, edit, or delete individual profiles inside APTUM Profiles, download a portable JSON copy of your profiles and saved shortlist anytime, or permanently wipe all local data from your browser in one click via "Delete all local data".',
        },
        {
          heading: '4. Commercial Launch Governance & Contact',
          body: 'APTUM is currently operating as an independent working prototype launching from Singapore for global shoppers. Prior to enabling cloud accounts, cross-device sync, or merchant API integrations, APTUM will publish updated consent notices and Data Protection Officer (DPO) contact details compliant with the Singapore Personal Data Protection Act (PDPA), EU/UK GDPR, and applicable regional privacy laws. © 2026 APTUM. All rights reserved.',
        },
      ],
    },
    terms: {
      eyebrow: 'Intellectual Property, Copyright & Terms · APTUM',
      title: 'Copyright & Terms of Use',
      updated: 'Effective December 2026 · Founder IP & Third-Party Imagery Notice',
      icon: <Scale className="h-4 w-4 text-[#60a5fa]" />,
      sections: [
        {
          heading: '1. Founder Exclusive Intellectual Property & Software Rights',
          body: 'All software development, system architecture, user interface design, visual layout, algorithmic sizing methodology, anthropometric calibration logic, and underlying source code of APTUM were solely conceived, engineered, and developed by the founder through independent intellectual development. The founder and APTUM claim full, exclusive intellectual property rights, copyright, and ownership over the entire APTUM platform, brand identity, interface, and software—expressly excluding third-party product photographs and external brand trademarks as detailed below. Unauthorized reproduction, reverse engineering, redistribution, or commercial exploitation of any part of the APTUM software or interface without prior written permission from the founder is strictly prohibited.',
        },
        {
          heading: '2. Product Photography Copyright & Non-Ownership Disclaimer',
          body: 'None of the clothing or product photographs displayed on APTUM belong to us. All product images, brand names, logos, and garment visual assets belong exclusively to their respective clothing companies and official retailers. APTUM and its founder make zero claim of ownership, copyright, or authorship over any product photographs shown on this platform. Images are referenced strictly to help shoppers identify official garments and navigate directly to each brand’s official store page.',
        },
        {
          heading: '3. Independent Platform — Third-Party Brand Trademarks',
          body: 'APTUM is an independent algorithmic sizing and fashion discovery platform. All listed clothing brands (including Uniqlo, H&M, Zara, Nike, Adidas, Puma, Cotton On, Love, Bonito, The Editor’s Market, Levi’s, Giordano, Beyond The Vines, Subdued, White Fox, Brandy Melville, Skylar, Edikted, and all other featured labels) are registered trademarks of their respective owners and do not sponsor or endorse APTUM unless expressly stated.',
        },
        {
          heading: '4. Sizing Guidance, SGD Currency Conversion & Inquiries',
          body: 'APTUM pairs calibrated measurement estimation with audited official brand size charts and discloses uncertainty (±cm) transparently. All catalog prices are converted to and displayed in Singapore Dollars (SGD) for convenient comparison; live storefront prices may vary with exchange rates. For any legal, copyright, rights-holder takedown, licensing, or general inquiries regarding APTUM or any brand reference, please contact the founder directly at support@aptumsg.com or via the Contact Us form for prompt attention.',
        },
      ],
    },
    methodology: {
      eyebrow: 'How It Works · APTUM',
      title: 'How APTUM Works',
      updated: 'One fit profile · Exact sizes across 42+ brands',
      icon: <Compass className="h-4 w-4 text-[#60a5fa]" />,
      sections: [
        {
          heading: '1. What APTUM Does',
          body: 'Sizes vary wildly between brands—a Medium in one store can fit like a Small or Large in another. APTUM gives you one fit profile that translates your measurements into your exact recommended size across 42+ Singapore, Asian, and global brands before you buy.',
        },
        {
          heading: '2. How the App Works',
          body: 'Create your profile with a quick AI Fit Scan or enter your measurements manually. Then browse 1,150+ pieces by category, brand, or smart search, tap colour circles to preview official photos, see prices in SGD, save favourites, and tap straight through to the brand’s official store. You can also save separate profiles for friends or family.',
        },
        {
          heading: '3. How the AI Fit Scan Works',
          body: 'Upload 1–3 everyday photos with your height (plus optional weight or a brand size you already wear). Our vision AI uses your height as a scale ruler, adjusts for camera angle, shoes, and clothing bulk, and estimates your chest/bust, waist, and hips in centimetres—always showing the ±cm margin so you can edit any number. Photos are processed in memory only and deleted immediately.',
        },
        {
          heading: '4. Official Size Charts & Continuous Tuning',
          body: 'AI never guesses size labels blindly. APTUM matches your centimetres against each brand’s audited official size chart, accounting for garment cut and your fit preference (fitted, regular, relaxed, or oversized). Tap Tight, Perfect, or Loose after trying an item to fine-tune future recommendations—all saved privately on your device.',
        },
      ],
    },
  };

  const content = docs[doc];

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="relative my-auto max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#2c2c38] bg-[#121217] p-7 text-[#f5f5f7] shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close document"
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg text-[#a1a1aa] transition-colors hover:bg-[#1e1e27] hover:text-[#ffffff]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-[#60a5fa] uppercase">
          {content.icon}
          <span>{content.eyebrow}</span>
        </div>
        <h2 className="mt-2 font-display text-2xl font-semibold tracking-[-0.02em] text-[#ffffff]">
          {content.title}
        </h2>
        <p className="mt-1 text-xs text-[#7e7e8c]">{content.updated}</p>

        <div className="mt-5 divide-y divide-[#23232c] border-t border-[#23232c]">
          {content.sections.map((section) => (
            <div key={section.heading} className="py-4 first:pt-4 last:pb-1">
              <h3 className="font-display text-base font-semibold text-[#ffffff]">{section.heading}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#a1a1aa]">{section.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#23232c] pt-4">
          <span className="text-[11px] font-medium text-[#7e7e8c]">
            © 2026 APTUM. All rights reserved.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#ffffff] px-5 py-2 text-xs font-semibold text-[#09090b] transition-colors hover:bg-[#e4e4e7]"
          >
            Got it
          </button>
        </div>
      </section>
    </div>
  );
};

import React from 'react';
import { Download, Trash2 } from 'lucide-react';
import { resolveCleanedImageUrl } from '../lib/cleanedImageOverrides';
import { formatProductPrice } from '../lib/sizingEngine';
import { getStudioLookbookImage } from '../lib/studioLookbook';
import type { Brand, DisplayCurrencyCode, Product } from '../types/fitnote';

interface ShortlistSectionProps {
  savedProducts: Product[];
  brands: Brand[];
  displayCurrency?: DisplayCurrencyCode;
  onRemove: (productId: string) => void;
  onClearAll: () => void;
  onExportPersonalData: () => void;
  onSelectProduct: (product: Product) => void;
}

export const ShortlistSection: React.FC<ShortlistSectionProps> = ({
  savedProducts,
  brands,
  displayCurrency = 'SGD',
  onRemove,
  onClearAll,
  onExportPersonalData,
  onSelectProduct,
}) => {
  const brandById = new Map(brands.map((b) => [b.brand_id, b.name]));

  return (
    <section id="saved" className="border-t border-[#23232c] bg-[#09090b] py-16">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#60a5fa] uppercase">
              Saved Wardrobe
            </p>
            <h2 className="mt-1.5 font-display text-[1.95rem] font-semibold leading-[1.12] tracking-[-0.025em] text-[#ffffff]">
              Saved items
            </h2>
            <p className="mt-1.5 text-[14.5px] text-[#a1a1aa]">
              Stored privately on this device. Export your fit profile and saved items or clear them anytime.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onExportPersonalData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2c2c38] bg-[#121217] px-4 py-2 text-xs font-medium text-[#f5f5f7] transition-colors hover:border-[#60a5fa]/60 hover:bg-[#191920]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export my data</span>
            </button>
            {savedProducts.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-xs font-medium text-[#f87171] underline underline-offset-4 hover:text-[#fca5a5]"
              >
                Clear saved
              </button>
            )}
          </div>
        </div>

        {savedProducts.length === 0 ? (
          <div className="mt-7 rounded-xl border border-[#23232c] bg-[#121217] px-6 py-11 text-center text-sm text-[#a1a1aa]">
            No items saved yet. Tap the bookmark icon on any garment above to compare it later.
          </div>
        ) : (
          <div className="mt-7 divide-y divide-[#1f1f27] overflow-hidden rounded-xl border border-[#23232c] bg-[#121217]">
            {savedProducts.map((item) => (
              <div
                key={item.product_id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-[#2c2c38] bg-[#F5F5F4]">
                    <img
                      src={resolveCleanedImageUrl(item.image_url) || getStudioLookbookImage(item)}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const fallback = getStudioLookbookImage(item);
                        if (e.currentTarget.src !== fallback) {
                          e.currentTarget.src = fallback;
                        }
                      }}
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                  <div>
                    <p className="text-xs text-[#7e7e8c]">
                      {brandById.get(item.brand_id) ?? 'Brand'} · {item.category} ·{' '}
                      <span className="font-mono tabular-nums">{item.external_product_id}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectProduct(item)}
                      className="mt-0.5 text-left font-display text-base font-medium text-[#f5f5f7] transition-colors hover:text-[#60a5fa]"
                    >
                      {item.title}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-5">
                  <span className="font-mono text-sm font-medium text-[#f5f5f7] tabular-nums">
                    {formatProductPrice(
                      item.price,
                      item.currency,
                      'Check retailer',
                      displayCurrency
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectProduct(item)}
                    className="text-xs font-medium text-[#60a5fa] underline underline-offset-4 hover:text-[#93c5fd]"
                  >
                    Inspect
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(item.product_id)}
                    aria-label={`Remove ${item.title}`}
                    className="grid h-8 w-8 place-items-center rounded-lg text-[#7e7e8c] transition-colors hover:bg-[#ef4444]/15 hover:text-[#f87171]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

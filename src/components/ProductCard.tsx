import React, { useEffect, useState } from 'react';
import { Heart, ShoppingBag, Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/format';
import type { Product } from '../shared/types';
import { DirectReadyMadeOrderModal } from './DirectReadyMadeOrderModal';
import { SmartImage } from './SmartImage';

export function ProductCard({
  product,
  showDescription = false,
}: {
  product: Product;
  showDescription?: boolean;
}) {
  const { navigate, wishlistIds, toggleWishlist } = useStore();
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const isVariantAvailable = (v: Product['variants'][number] | undefined) =>
    Boolean(
      v &&
        v.isEnabled &&
        !v.isOutOfStock &&
        (product.productType === 'custom_stitching' || v.inventory.some((inv) => inv.stockQty > 0))
    );

  const firstAvailableIdx = product.variants.findIndex((v) => isVariantAvailable(v));
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(() =>
    firstAvailableIdx >= 0 ? firstAvailableIdx : 0
  );

  useEffect(() => {
    const idx = product.variants.findIndex((v) => isVariantAvailable(v));
    setSelectedVariantIdx(idx >= 0 ? idx : 0);
  }, [product.id]);

  const activeVariant = product.variants[selectedVariantIdx] || product.variants[0];
  const displayImage =
    activeVariant?.images?.[0] || product.primaryImages?.[0] || '';

  const baseComparisonVariant =
    (firstAvailableIdx >= 0 ? product.variants[firstAvailableIdx] : product.variants[0]) ||
    product.variants[0];
  const variantDelta = activeVariant
    ? activeVariant.priceAdjustment - (baseComparisonVariant?.priceAdjustment ?? 0)
    : 0;

  const baseDisplayPrice = Math.max(0, product.priceBreakdown.unitTotal + variantDelta);
  const originalDisplayPrice = Math.max(
    baseDisplayPrice,
    (product.priceBreakdown.originalUnitPrice ?? product.priceBreakdown.unitTotal) + variantDelta
  );
  const isTaskSpecialApplied = Boolean(
    product.priceBreakdown.taskSpecialPriceApplied || product.specialPriceUnlocked
  );
  const rawSpecialBase =
    product.taskCompletionPrice != null ? Math.round(Number(product.taskCompletionPrice)) : 0;
  const specialDisplayPrice =
    rawSpecialBase > 0
      ? Math.max(0, rawSpecialBase + (activeVariant?.priceAdjustment ?? 0))
      : null;
  const normalDisplayPrice = Math.max(
    baseDisplayPrice,
    originalDisplayPrice
  );
  const hasTasksPriceOption = Boolean(
    product.tasksEnabled &&
      specialDisplayPrice !== null &&
      specialDisplayPrice > 0 &&
      specialDisplayPrice < normalDisplayPrice
  );

  const activeVariantAvailable = isVariantAvailable(activeVariant);
  const availableSizes = activeVariant && activeVariantAvailable
    ? activeVariant.inventory
        .filter((inv) => product.productType === 'custom_stitching' || inv.stockQty > 0)
        .map((inv) => inv.sizeCode)
    : [];

  const [selectedSize, setSelectedSize] = useState<string>(() => availableSizes[0] || '');
  useEffect(() => {
    if (!availableSizes.includes(selectedSize)) {
      setSelectedSize(availableSizes[0] || '');
    }
  }, [product.id, selectedVariantIdx, availableSizes.join('|')]);

  const isWishlisted = wishlistIds.includes(product.id);
  const reviewCount = product.reviewSummary?.reviewCount || 0;
  const averageRating = product.reviewSummary?.averageRating || 0;

  return (
    <article className="group flex flex-col min-w-0 h-full">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#EFECE6] dark:bg-[#18181D] border border-[#E8E4DC] dark:border-[#27272C]">
        <button
          type="button"
          onClick={() => navigate(`/product/${product.slug}`)}
          className="block w-full h-full cursor-pointer text-left"
        >
          <SmartImage
            src={displayImage}
            alt={`${product.name} in ${activeVariant?.colorName || 'Signature'}`}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        </button>

        {isTaskSpecialApplied && (
          <span className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 px-2 py-0.5 rounded bg-[#166534] text-white text-[10px] sm:text-[11px] font-semibold tracking-wide">
            ZENZE UNLOCKED
          </span>
        )}

        <button
          type="button"
          onClick={() => toggleWishlist(product.id)}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className={`absolute top-2.5 right-2.5 sm:top-3 sm:right-3 w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer bg-[#FFFFFF]/90 dark:bg-[#16161A]/90 border border-[#E8E4DC] dark:border-[#2E2E35] ${
            isWishlisted
              ? 'text-[#8C1D2F] dark:text-[#C43E52]'
              : 'text-[#6B6862] hover:text-[#141413] dark:text-[#A39F97] dark:hover:text-[#F5F3EE]'
          }`}
        >
          <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
        </button>
      </div>

      <div className="pt-3 sm:pt-3.5 space-y-1.5 flex-1 flex flex-col justify-between min-w-0">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[#6B6862] dark:text-[#A39F97]">
            <span className="truncate min-w-0">
              {product.productType === 'custom_stitching'
                ? 'Custom Stitching'
                : 'Ready-to-Ship'}
            </span>
            <span className="shrink-0 truncate max-w-[48%]" title={product.collectionName}>
              {product.collectionName || product.categoryName}
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/product/${product.slug}`)}
            className="block text-left w-full cursor-pointer min-w-0"
          >
            <h3 className="text-sm sm:text-base font-semibold text-[#141413] dark:text-[#F5F3EE] group-hover:text-[#8C1D2F] dark:group-hover:text-[#C43E52] transition-colors line-clamp-2 break-words leading-snug">
              {product.name}
            </h3>
          </button>

          {showDescription && product.description && (
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97] line-clamp-2 leading-relaxed">
              {product.description}
            </p>
          )}

          {reviewCount > 0 && (
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#141413] dark:text-[#F5F3EE]">
              <Star className="w-3.5 h-3.5 fill-[#B45309] text-[#B45309]" />
              <span className="font-mono-tabular">{averageRating.toFixed(1)}</span>
              <span className="text-[#6B6862] dark:text-[#A39F97] font-mono-tabular">({reviewCount})</span>
            </div>
          )}

          {/* Interactive colour swatches (shown only when extra colours or named colours are configured) */}
          {(product.variants.length > 1 || product.variants.some((v) => v.colorName.trim() !== '')) && (
            <div className="flex items-center flex-wrap gap-2 pt-0.5">
              {product.variants.map((variant, idx) => {
                const avail = isVariantAvailable(variant);
                const namedColor = variant.colorName.trim();
                const label = namedColor || `Colour option ${idx + 1}`;
                const thumb = variant.images?.[0] || product.primaryImages?.[0] || '';
                return namedColor ? (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={!avail}
                    onClick={() => {
                      if (avail) setSelectedVariantIdx(idx);
                    }}
                    title={avail ? label : `${label} (Out of Stock)`}
                    aria-label={avail ? `Select ${label}` : `${label} Out of Stock`}
                    className={`relative w-4 h-4 rounded-full transition-transform border before:content-[''] before:absolute before:-inset-1 ${
                      !avail
                        ? 'opacity-35 cursor-not-allowed border-[#DC2626]/60'
                        : idx === selectedVariantIdx
                          ? 'scale-110 ring-2 ring-[#141413] dark:ring-[#F5F3EE] ring-offset-2 ring-offset-[#FAF9F7] dark:ring-offset-[#0E0E10] border-black/25 dark:border-white/25 cursor-pointer'
                          : 'border-black/25 dark:border-white/25 hover:scale-110 cursor-pointer'
                    }`}
                    style={{ backgroundColor: variant.colorHex }}
                  />
                ) : (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={!avail}
                    onClick={() => {
                      if (avail) setSelectedVariantIdx(idx);
                    }}
                    title={avail ? label : `${label} (Out of Stock)`}
                    aria-label={avail ? label : `${label} Out of Stock`}
                    className={`relative w-6 h-7 rounded overflow-hidden transition-transform border ${
                      !avail
                        ? 'opacity-35 cursor-not-allowed border-[#DC2626]/60'
                        : idx === selectedVariantIdx
                          ? 'ring-2 ring-[#141413] dark:ring-[#F5F3EE] border-transparent cursor-pointer'
                          : 'border-[#E8E4DC] dark:border-[#27272C] hover:opacity-90 cursor-pointer'
                    }`}
                  >
                    <SmartImage src={thumb} alt={label} className="w-full h-full object-cover" />
                  </button>
                );
              })}
              {(activeVariant?.colorName?.trim() || !activeVariantAvailable) && (
                <span className="text-xs text-[#6B6862] dark:text-[#A39F97] ml-0.5 truncate max-w-full">
                  {activeVariant?.colorName?.trim()}
                  {!activeVariantAvailable && (activeVariant?.colorName?.trim() ? ' · Out of Stock' : 'Out of Stock')}
                </span>
              )}
            </div>
          )}

          {availableSizes.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] mr-0.5">
                Sizes
              </span>
              {availableSizes.map((sz) => {
                const isSelected = selectedSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-1.5 py-0.5 text-[10px] font-mono-tabular font-medium rounded border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#141413] bg-[#141413] text-white dark:border-[#F5F3EE] dark:bg-[#F5F3EE] dark:text-[#141413]'
                        : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1E1E24] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
              Out of Stock
            </p>
          )}
        </div>

        <div className="space-y-2 pt-1.5 min-w-0">
          {hasTasksPriceOption && specialDisplayPrice !== null ? (
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-1.5 min-[420px]:gap-2 pt-1 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97] truncate">
                  Total Price
                </span>
                <span
                  className={`text-sm font-semibold font-mono-tabular ${
                    isTaskSpecialApplied
                      ? 'line-through text-[#8E8980]'
                      : 'text-[#141413] dark:text-[#F5F3EE]'
                  }`}
                >
                  {formatINR(normalDisplayPrice)}
                </span>
              </div>
              <div className="min-w-0 min-[420px]:text-right">
                <span
                  className={`block text-[10px] uppercase tracking-wider font-semibold truncate ${
                    isTaskSpecialApplied
                      ? 'text-[#15803D] dark:text-[#86EFAC]'
                      : 'text-[#8C1D2F] dark:text-[#E06D7E]'
                  }`}
                >
                  ZENZE UNLOCK
                </span>
                <span
                  className={`text-xs min-[420px]:text-sm font-bold font-mono-tabular break-words ${
                    isTaskSpecialApplied
                      ? 'text-[#15803D] dark:text-[#86EFAC]'
                      : 'text-[#6B6862] dark:text-[#A39F97]'
                  }`}
                >
                  {formatINR(specialDisplayPrice)} {isTaskSpecialApplied ? '· Unlocked' : '· Locked'}
                </span>
              </div>
              <span className="min-[420px]:col-span-2 text-[11px] sm:text-xs text-[#15803D] dark:text-[#86EFAC] font-medium">
                Cash on Delivery Available
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 pt-1 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <div className="min-w-0">
                <span className="block text-[10px] uppercase tracking-wider text-[#6B6862] dark:text-[#A39F97]">
                  Total Price
                </span>
                <span className="text-sm sm:text-[15px] font-semibold font-mono-tabular text-[#141413] dark:text-[#F5F3EE]">
                  {formatINR(normalDisplayPrice)}
                </span>
              </div>
              <span className="text-[11px] sm:text-xs text-[#15803D] dark:text-[#86EFAC] font-medium">
                Cash on Delivery Available
              </span>
            </div>
          )}

          <div className="flex flex-col min-[420px]:flex-row items-stretch min-[420px]:items-center gap-1.5 min-[420px]:gap-2">
            {product.productType === 'ready_to_ship' && (
              <button
                type="button"
                disabled={!activeVariantAvailable || availableSizes.length === 0}
                onClick={() => setOrderModalOpen(true)}
                className="min-h-[40px] px-3 py-2 rounded-md bg-[#8C1D2F] hover:bg-[#731625] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 min-[420px]:shrink-0"
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>Order</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate(`/product/${product.slug}`)}
              className="flex-1 min-h-[40px] py-2 px-3 rounded-md border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs font-medium text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] transition-colors cursor-pointer whitespace-nowrap"
            >
              View Product
            </button>
          </div>
        </div>
      </div>

      {orderModalOpen && (
        <DirectReadyMadeOrderModal
          product={product}
          initialVariantId={activeVariant?.id}
          initialSize={selectedSize}
          onClose={() => setOrderModalOpen(false)}
        />
      )}
    </article>
  );
}

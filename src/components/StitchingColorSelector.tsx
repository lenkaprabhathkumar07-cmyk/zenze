import React, { useState } from 'react';
import { Check, Palette, Upload, X } from 'lucide-react';
import { SmartImage } from './SmartImage';
import { apiRequest } from '../lib/api';
import type { TailorDesignRecord } from '../shared/types';

interface StitchingColorSelectorProps {
  design: TailorDesignRecord;
  selectedColor: string;
  onSelectColor: (colorName: string) => void;
  customColorRequested: boolean;
  onToggleCustomColor: (requested: boolean) => void;
  customColorDescription: string;
  onChangeCustomColorDescription: (value: string) => void;
  colorReferenceImages: string[];
  onChangeColorReferenceImages: (images: string[]) => void;
  customerToken: string | null;
  onPreviewImage?: (url: string, label: string) => void;
  onError?: (msg: string) => void;
}

export function StitchingColorSelector({
  design,
  selectedColor,
  onSelectColor,
  customColorRequested,
  onToggleCustomColor,
  customColorDescription,
  onChangeCustomColorDescription,
  colorReferenceImages,
  onChangeColorReferenceImages,
  customerToken,
  onPreviewImage,
  onError,
}: StitchingColorSelectorProps) {
  const [uploading, setUploading] = useState(false);
  const availableColors = Array.isArray(design.availableColors) ? design.availableColors : [];
  const hasAvailableColors = availableColors.length > 0;
  const allowsCustom = Boolean(design.customColorsAccepted);

  if (!hasAvailableColors && !allowsCustom) {
    return null;
  }

  const selectedOption = !customColorRequested
    ? availableColors.find((c) => c.name === selectedColor)
    : undefined;

  const handleUploadRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const next = [...colorReferenceImages];
      for (let i = 0; i < files.length && next.length < 4; i++) {
        const file = files[i];
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read colour reference image.'));
          reader.readAsDataURL(file);
        });
        const uploaded = await apiRequest<{ url: string }>(
          '/api/customer/custom-designs/upload-image',
          {
            method: 'POST',
            token: customerToken,
            body: { dataUrl, fileName: file.name },
          }
        );
        if (uploaded.url && !next.includes(uploaded.url)) {
          next.push(uploaded.url);
        }
      }
      onChangeColorReferenceImages(next.slice(0, 4));
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to upload colour reference image.';
      if (onError) onError(msg);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
          <Palette className="w-3.5 h-3.5 text-[#C8A46B]" />
          <span>Colour Options</span>
        </div>
        {allowsCustom ? (
          <span className="text-[11px] font-medium text-[#15803D] dark:text-[#86EFAC]">
            Custom colour requests accepted
          </span>
        ) : (
          <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Available colours only
          </span>
        )}
      </div>

      {hasAvailableColors && (
        <div className="flex flex-wrap gap-2">
          {availableColors.map((opt, idx) => {
            const active = !customColorRequested && selectedColor === opt.name;
            return (
              <button
                key={`${design.id}-copt-${idx}-${opt.name}`}
                type="button"
                onClick={() => {
                  onToggleCustomColor(false);
                  onSelectColor(opt.name);
                }}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#141413] bg-[#141413] text-white dark:border-[#C8A46B] dark:bg-[#C8A46B] dark:text-[#141413] font-semibold'
                    : 'border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:border-[#C8A46B]'
                }`}
              >
                {opt.hex && (
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: opt.hex }}
                  />
                )}
                {opt.imageUrl && (
                  <span className="w-5 h-5 rounded overflow-hidden border border-black/10 shrink-0">
                    <SmartImage
                      src={opt.imageUrl}
                      alt={opt.name}
                      className="w-full h-full object-cover"
                    />
                  </span>
                )}
                <span>{opt.name}</span>
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* Selected admin colour reference image preview */}
      {selectedOption?.imageUrl && (
        <div className="p-2.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              onPreviewImage?.(selectedOption.imageUrl!, `${selectedOption.name} Colour Reference`)
            }
            className="w-14 h-14 rounded-md overflow-hidden border border-[#E8E4DC] shrink-0 cursor-pointer"
          >
            <SmartImage
              src={selectedOption.imageUrl}
              alt={selectedOption.name}
              className="w-full h-full object-cover"
            />
          </button>
          <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8]">
            <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
              Reference for {selectedOption.name}
            </div>
            <div>Click photo to view larger.</div>
          </div>
        </div>
      )}

      {/* Custom Colour Request (rendered ONLY when admin enables customColorsAccepted) */}
      {allowsCustom && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => onToggleCustomColor(!customColorRequested)}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              customColorRequested
                ? 'border-[#C8A46B] bg-[#C8A46B]/15 text-[#141413] dark:text-[#F5F3EE]'
                : 'border-dashed border-[#C8A46B]/80 bg-white dark:bg-[#16161A] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#C8A46B]/10'
            }`}
          >
            <Palette className="w-3.5 h-3.5 text-[#C8A46B]" />
            <span>
              {customColorRequested
                ? 'Custom Colour Request Enabled'
                : 'Request a Different Colour'}
            </span>
          </button>

          {customColorRequested && (
            <div className="p-3 rounded-xl border border-[#C8A46B]/55 bg-white dark:bg-[#16161A] space-y-3">
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#141413] dark:text-[#F5F3EE]">
                  Describe Your Preferred Colour
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={customColorDescription}
                  onChange={(e) => onChangeCustomColorDescription(e.target.value)}
                  placeholder="e.g. Deep wine maroon matching the border in my photo..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Upload Colour Reference Photo(s) (Optional, up to 4)
                  </span>
                  {colorReferenceImages.length < 4 && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] font-semibold cursor-pointer hover:border-[#C8A46B]">
                      <Upload className="w-3 h-3" />
                      <span>{uploading ? 'Uploading...' : 'Upload Photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={handleUploadRef}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {colorReferenceImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {colorReferenceImages.map((imgUrl, idx) => (
                      <div
                        key={`cust-cref-${idx}`}
                        className="relative w-16 h-16 rounded-lg overflow-hidden border border-[#C8A46B]/60 bg-[#EFECE6]"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage?.(imgUrl, `Your Colour Reference #${idx + 1}`)
                          }
                          className="w-full h-full cursor-pointer"
                        >
                          <SmartImage
                            src={imgUrl}
                            alt={`Colour reference ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeColorReferenceImages(
                              colorReferenceImages.filter((_, i) => i !== idx)
                            )
                          }
                          aria-label="Remove reference photo"
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

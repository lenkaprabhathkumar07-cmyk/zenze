import React, { useState } from 'react';
import { uploadMediaFile, type UploadProgressState } from '../../lib/mediaUploadClient';
import { UploadStatusIndicator } from './UploadStatusIndicator';
import { ALLOWED_MEDIA_ACCEPT } from '../../shared/mediaUpload';
import {
  FileText,
  Palette,
  Plus,
  Scissors,
  Shirt,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../SmartImage';
import { apiRequest } from '../../lib/api';
import type { TailorDesignColorOption, TailorDesignRecord } from '../../shared/types';

export interface DesignDetailsDraft {
  availableColors: TailorDesignColorOption[];
  customColorsAccepted: boolean;
  doubleStitchingLocations: string;
  stitchingType: string;
  specialStitchingInstructions: string;
  extraCareAreas: string;
  fabricType: string;
  fabricQualityDescription: string;
  dupattaAvailability: string;
  liningAvailability: string;
  sleevesDetails: string;
  neckDesignDetails: string;
  dressSpecificInfo: string;
  tailorNotes: string;
  designLimitations: string;
}

export function createEmptyDesignDetailsDraft(): DesignDetailsDraft {
  return {
    availableColors: [],
    customColorsAccepted: false,
    doubleStitchingLocations: '',
    stitchingType: '',
    specialStitchingInstructions: '',
    extraCareAreas: '',
    fabricType: '',
    fabricQualityDescription: '',
    dupattaAvailability: '',
    liningAvailability: '',
    sleevesDetails: '',
    neckDesignDetails: '',
    dressSpecificInfo: '',
    tailorNotes: '',
    designLimitations: '',
  };
}

export function designDetailsFromRecord(d: TailorDesignRecord): DesignDetailsDraft {
  return {
    availableColors: Array.isArray(d.availableColors)
      ? d.availableColors.map((c) => ({
          name: c.name || '',
          hex: c.hex || undefined,
          imageUrl: c.imageUrl || undefined,
        }))
      : [],
    customColorsAccepted: Boolean(d.customColorsAccepted),
    doubleStitchingLocations: d.doubleStitchingLocations || '',
    stitchingType: d.stitchingType || '',
    specialStitchingInstructions: d.specialStitchingInstructions || '',
    extraCareAreas: d.extraCareAreas || '',
    fabricType: d.fabricType || '',
    fabricQualityDescription: d.fabricQualityDescription || '',
    dupattaAvailability: d.dupattaAvailability || '',
    liningAvailability: d.liningAvailability || '',
    sleevesDetails: d.sleevesDetails || '',
    neckDesignDetails: d.neckDesignDetails || '',
    dressSpecificInfo: d.dressSpecificInfo || '',
    tailorNotes: d.tailorNotes || '',
    designLimitations: d.designLimitations || '',
  };
}

export function serializeDesignDetailsPayload(draft: DesignDetailsDraft) {
  return {
    availableColors: draft.availableColors
      .map((c) => ({
        name: c.name.trim(),
        ...(c.hex && /^#[0-9a-fA-F]{6}$/.test(c.hex.trim()) ? { hex: c.hex.trim() } : {}),
        ...(c.imageUrl?.trim() ? { imageUrl: c.imageUrl.trim() } : {}),
      }))
      .filter((c) => c.name.length > 0),
    customColorsAccepted: Boolean(draft.customColorsAccepted),
    doubleStitchingLocations: draft.doubleStitchingLocations.trim(),
    stitchingType: draft.stitchingType.trim(),
    specialStitchingInstructions: draft.specialStitchingInstructions.trim(),
    extraCareAreas: draft.extraCareAreas.trim(),
    fabricType: draft.fabricType.trim(),
    fabricQualityDescription: draft.fabricQualityDescription.trim(),
    dupattaAvailability: draft.dupattaAvailability.trim(),
    liningAvailability: draft.liningAvailability.trim(),
    sleevesDetails: draft.sleevesDetails.trim(),
    neckDesignDetails: draft.neckDesignDetails.trim(),
    dressSpecificInfo: draft.dressSpecificInfo.trim(),
    tailorNotes: draft.tailorNotes.trim(),
    designLimitations: draft.designLimitations.trim(),
  };
}

interface DesignDetailsEditorProps {
  idPrefix: string;
  value: DesignDetailsDraft;
  onChange: (next: DesignDetailsDraft) => void;
  token: string;
  onError?: (msg: string) => void;
}

export function DesignDetailsEditor({
  idPrefix,
  value,
  onChange,
  token,
  onError,
}: DesignDetailsEditorProps) {
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);

  const patch = (partial: Partial<DesignDetailsDraft>) => {
    onChange({ ...value, ...partial });
  };

  const addColorRow = () => {
    if (value.availableColors.length >= 24) return;
    patch({
      availableColors: [...value.availableColors, { name: '' }],
    });
  };

  const updateColorRow = (index: number, partial: Partial<TailorDesignColorOption>) => {
    const next = value.availableColors.map((row, idx) =>
      idx === index ? { ...row, ...partial } : row
    );
    patch({ availableColors: next });
  };

  const removeColorRow = (index: number) => {
    patch({
      availableColors: value.availableColors.filter((_, idx) => idx !== index),
    });
  };

  const [uploadState, setUploadState] = useState<UploadProgressState | null>(null);

  const handleUploadColorImage = async (
    index: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIdx(index);
    try {
      const uploaded = await uploadMediaFile({
        file,
        token,
        endpoint: '/api/tailor/upload-image',
        purpose: 'tailor_media',
        allowedKind: 'image_or_video',
        onProgress: (state) => setUploadState(state),
      });
      updateColorRow(index, { imageUrl: uploaded.url });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to upload colour reference media.';
      if (onError) onError(msg);
    } finally {
      setUploadingIdx(null);
      e.target.value = '';
    }
  };

  const inputClass =
    'w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-xs text-[#141413] dark:text-[#F5F3EE]';

  return (
    <div className="p-4 rounded-xl border border-[#C8A46B]/55 bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-5 text-xs">
      <div className="border-b border-[#E8E4DC] dark:border-[#27272C] pb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-base sm:text-lg font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Design Details &amp; Tailor Instructions
          </h4>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            Independent for this design only. Only fields you fill in will appear to customers under &ldquo;About This Dress&rdquo;.
          </p>
        </div>
      </div>

      {/* A. Available Colours */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-[#C8A46B]" />
            <span>A. Available Colours</span>
          </div>
          <button
            type="button"
            onClick={addColorRow}
            disabled={value.availableColors.length >= 24}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#141413] dark:border-[#C8A46B] text-[#141413] dark:text-[#F5F3EE] text-[11px] font-semibold cursor-pointer disabled:opacity-45"
          >
            <Plus className="w-3 h-3" />
            <span>Add Colour</span>
          </button>
        </div>

        {value.availableColors.length === 0 ? (
          <div className="p-3 rounded-lg border border-dashed border-[#E8E4DC] dark:border-[#27272C] bg-white/70 dark:bg-[#16161A]/60 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            No colour options added yet. Click &ldquo;Add Colour&rdquo; to list available dress colours and optional reference photos.
          </div>
        ) : (
          <div className="space-y-2.5">
            {value.availableColors.map((row, idx) => (
              <div
                key={`${idPrefix}-color-${idx}`}
                className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <div className="flex-1 min-w-0">
                  <label className="sr-only" htmlFor={`${idPrefix}-color-name-${idx}`}>
                    Colour Name
                  </label>
                  <input
                    id={`${idPrefix}-color-name-${idx}`}
                    type="text"
                    maxLength={60}
                    value={row.name}
                    onChange={(e) => updateColorRow(idx, { name: e.target.value })}
                    placeholder="e.g. Emerald Green, Champagne Gold, Ivory"
                    className={inputClass}
                  />
                </div>

                {/* Optional hex swatch */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    className="text-[10px] text-[#6B6862] dark:text-[#A39F97]"
                    htmlFor={`${idPrefix}-color-hex-${idx}`}
                  >
                    Swatch
                  </label>
                  <input
                    id={`${idPrefix}-color-hex-${idx}`}
                    type="color"
                    value={row.hex && /^#[0-9a-fA-F]{6}$/.test(row.hex) ? row.hex : '#141413'}
                    onChange={(e) => updateColorRow(idx, { hex: e.target.value })}
                    className="w-8 h-8 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-transparent cursor-pointer p-0.5"
                    title="Pick swatch colour"
                  />
                  {row.hex && (
                    <button
                      type="button"
                      onClick={() => updateColorRow(idx, { hex: undefined })}
                      title="Clear swatch"
                      className="p-1 text-[#6B6862] hover:text-[#141413] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Optional reference image */}
                <div className="flex items-center gap-2 shrink-0">
                  {row.imageUrl ? (
                    <div className="relative w-10 h-10 rounded-md overflow-hidden border border-[#E8E4DC] dark:border-[#27272C]">
                      <SmartImage
                        src={row.imageUrl}
                        alt={row.name || 'Colour reference'}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => updateColorRow(idx, { imageUrl: undefined })}
                        aria-label="Remove colour reference image"
                        className="absolute top-0 right-0 bg-black/75 text-white text-[9px] px-1 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ) : (
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] font-medium cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{uploadingIdx === idx ? 'Uploading...' : 'Ref Photo / Video'}</span>
                      <input
                        type="file"
                        accept={ALLOWED_MEDIA_ACCEPT}
                        onChange={(e) => handleUploadColorImage(idx, e)}
                        className="hidden"
                      />
                    </label>
                  )}
                  {uploadState && uploadingIdx === idx && (
                    <UploadStatusIndicator state={uploadState} className="mt-1 w-full" />
                  )}

                  <button
                    type="button"
                    onClick={() => removeColorRow(idx)}
                    aria-label="Remove colour"
                    className="p-1.5 text-[#DC2626] hover:bg-[#FEE2E2]/40 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* B. Customer Colour Requests Toggle */}
        <div className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] space-y-1.5">
          <div className="font-semibold text-[#141413] dark:text-[#F5F3EE]">
            B. Customer Colour Requests
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={value.customColorsAccepted}
              onChange={(e) => patch({ customColorsAccepted: e.target.checked })}
              className="mt-0.5 accent-[#141413] dark:accent-[#C8A46B] w-4 h-4 shrink-0"
            />
            <span className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] leading-relaxed">
              <strong className="text-[#141413] dark:text-[#F5F3EE]">
                {value.customColorsAccepted
                  ? 'Custom colours accepted'
                  : 'Available colours only'}
              </strong>{' '}
              —{' '}
              {value.customColorsAccepted
                ? 'Customers may request a different colour, describe their shade, and upload reference photos.'
                : 'Enable to let customers request a custom colour and upload colour reference photos for this design.'}
            </span>
          </label>
        </div>
      </div>

      {/* C. Stitching Details */}
      <div className="space-y-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
          <Scissors className="w-3.5 h-3.5 text-[#C8A46B]" />
          <span>C. Stitching Details</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-stitch-type`}
              className="block text-[11px] font-semibold mb-1"
            >
              Stitching Type &amp; Finishing
            </label>
            <input
              id={`${idPrefix}-stitch-type`}
              type="text"
              value={value.stitchingType}
              onChange={(e) => patch({ stitchingType: e.target.value })}
              placeholder="e.g. Overlock finishing, French seams, hidden zip"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-double-stitch`}
              className="block text-[11px] font-semibold mb-1"
            >
              Double Stitching Locations
            </label>
            <input
              id={`${idPrefix}-double-stitch`}
              type="text"
              value={value.doubleStitchingLocations}
              onChange={(e) => patch({ doubleStitchingLocations: e.target.value })}
              placeholder="e.g. Side seams, armholes, waist joint"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-special-stitch`}
              className="block text-[11px] font-semibold mb-1"
            >
              Special Stitching Instructions
            </label>
            <textarea
              id={`${idPrefix}-special-stitch`}
              rows={2}
              value={value.specialStitchingInstructions}
              onChange={(e) => patch({ specialStitchingInstructions: e.target.value })}
              placeholder="e.g. Keep 1.5 inch side margin for future alteration"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-extra-care`}
              className="block text-[11px] font-semibold mb-1"
            >
              Extra Care Areas
            </label>
            <textarea
              id={`${idPrefix}-extra-care`}
              rows={2}
              value={value.extraCareAreas}
              onChange={(e) => patch({ extraCareAreas: e.target.value })}
              placeholder="e.g. Delicate organza hem, heavy zari border near neckline"
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* D. Dress Information */}
      <div className="space-y-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
          <Shirt className="w-3.5 h-3.5 text-[#C8A46B]" />
          <span>D. Dress Information</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-fabric-type`}
              className="block text-[11px] font-semibold mb-1"
            >
              Fabric Name &amp; Material
            </label>
            <input
              id={`${idPrefix}-fabric-type`}
              type="text"
              value={value.fabricType}
              onChange={(e) => patch({ fabricType: e.target.value })}
              placeholder="e.g. Pure Silk, Georgette, Chanderi Cotton"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-fabric-quality`}
              className="block text-[11px] font-semibold mb-1"
            >
              Fabric Quality &amp; Description
            </label>
            <input
              id={`${idPrefix}-fabric-quality`}
              type="text"
              value={value.fabricQualityDescription}
              onChange={(e) => patch({ fabricQualityDescription: e.target.value })}
              placeholder="e.g. Lightweight, breathable, soft sheen, non-sheer"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-dupatta`}
              className="block text-[11px] font-semibold mb-1"
            >
              Dupatta Availability
            </label>
            <input
              id={`${idPrefix}-dupatta`}
              type="text"
              list={`${idPrefix}-dupatta-options`}
              value={value.dupattaAvailability}
              onChange={(e) => patch({ dupattaAvailability: e.target.value })}
              placeholder="Leave blank if not specified"
              className={inputClass}
            />
            <datalist id={`${idPrefix}-dupatta-options`}>
              <option value="Included" />
              <option value="Not Included" />
              <option value="Available as Optional Add-on" />
            </datalist>
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-lining`}
              className="block text-[11px] font-semibold mb-1"
            >
              Lining Availability
            </label>
            <input
              id={`${idPrefix}-lining`}
              type="text"
              list={`${idPrefix}-lining-options`}
              value={value.liningAvailability}
              onChange={(e) => patch({ liningAvailability: e.target.value })}
              placeholder="Leave blank if not specified"
              className={inputClass}
            />
            <datalist id={`${idPrefix}-lining-options`}>
              <option value="Included – Full Cotton Lining" />
              <option value="Included – Crepe Lining" />
              <option value="Included – Satin Lining" />
              <option value="Not Included" />
              <option value="Optional" />
            </datalist>
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-sleeves`}
              className="block text-[11px] font-semibold mb-1"
            >
              Sleeves Details
            </label>
            <input
              id={`${idPrefix}-sleeves`}
              type="text"
              value={value.sleevesDetails}
              onChange={(e) => patch({ sleevesDetails: e.target.value })}
              placeholder="e.g. Elbow-length with lace cuff, detachable"
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-neck`}
              className="block text-[11px] font-semibold mb-1"
            >
              Neck Design Details
            </label>
            <input
              id={`${idPrefix}-neck`}
              type="text"
              value={value.neckDesignDetails}
              onChange={(e) => patch({ neckDesignDetails: e.target.value })}
              placeholder="e.g. Sweetheart front, deep keyhole back with tie"
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label
              htmlFor={`${idPrefix}-other-info`}
              className="block text-[11px] font-semibold mb-1"
            >
              Other Dress-Specific Information
            </label>
            <textarea
              id={`${idPrefix}-other-info`}
              rows={2}
              value={value.dressSpecificInfo}
              onChange={(e) => patch({ dressSpecificInfo: e.target.value })}
              placeholder="e.g. Flare circumference, tassel finish, wash care, hook placement..."
              className={inputClass}
            />
          </div>
        </div>
      </div>

      {/* E. Tailor Notes */}
      <div className="space-y-2.5 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
        <div className="font-semibold text-[#141413] dark:text-[#F5F3EE] flex items-center gap-1.5">
          <FileText className="w-3.5 h-3.5 text-[#C8A46B]" />
          <span>E. Tailor Notes</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`${idPrefix}-tailor-notes`}
              className="block text-[11px] font-semibold mb-1"
            >
              Detailed Tailor Notes
            </label>
            <textarea
              id={`${idPrefix}-tailor-notes`}
              rows={3}
              value={value.tailorNotes}
              onChange={(e) => patch({ tailorNotes: e.target.value })}
              placeholder="Notes from the tailor specific to stitching this design..."
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-limitations`}
              className="block text-[11px] font-semibold mb-1"
            >
              Special Instructions or Design Limitations
            </label>
            <textarea
              id={`${idPrefix}-limitations`}
              rows={3}
              value={value.designLimitations}
              onChange={(e) => patch({ designLimitations: e.target.value })}
              placeholder="e.g. Cannot shorten below knee due to border pattern"
              className={inputClass}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

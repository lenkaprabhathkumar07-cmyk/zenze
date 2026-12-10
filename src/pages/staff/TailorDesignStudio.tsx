import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Scissors,
  Upload,
  X,
} from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type { FashionDepartment, TailorDesignRecord } from '../../shared/types';

const DRESS_CATEGORIES = [
  'Anarkali Suit / Gown',
  'Bridal / Festive Lehenga',
  'Evening Couture Gown',
  'Kurti & Trouser Set',
  'Designer Saree Blouse',
  'Saree Gown',
  'Western Midi / Wrap Dress',
  'Co-ord Set',
  'Bandhgala / Sherwani',
  'Tailored Suit / Kurta',
  'Other Bespoke Dress',
];

const AVAILABILITY_OPTIONS = [
  'In Stock',
  'Limited Stock',
  'Made to Order',
  'Customer Fabric Supported',
];

export function TailorDesignStudio({
  token,
  tailorName,
  onDataUpdated,
}: {
  token: string;
  tailorName: string;
  onDataUpdated?: () => Promise<void> | void;
}) {
  const [designs, setDesigns] = useState<TailorDesignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState<FashionDepartment>('Womens');
  const [categoryName, setCategoryName] = useState(DRESS_CATEGORIES[0]);
  const [fabricType, setFabricType] = useState('');
  const [fabricInfo, setFabricInfo] = useState('');
  const [fabricAvailability, setFabricAvailability] = useState('In Stock');
  const [stitchingDetails, setStitchingDetails] = useState('');
  const [fabricPrice, setFabricPrice] = useState<string>('1800');
  const [stitchingCharges, setStitchingCharges] = useState<string>('1400');
  const [totalPrice, setTotalPrice] = useState<string>('3200');
  const [autoTotal, setAutoTotal] = useState(true);
  const [estimatedDeliveryDays, setEstimatedDeliveryDays] = useState<string>('10');
  const [description, setDescription] = useState('');
  const [otherDetails, setOtherDetails] = useState('');
  const [customizationAvailable, setCustomizationAvailable] = useState(true);
  const [images, setImages] = useState<string[]>([]);

  const loadOwnDesigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ designs: TailorDesignRecord[] }>('/api/tailor/designs', {
        token,
      });
      setDesigns(Array.isArray(res.designs) ? res.designs : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your designs.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadOwnDesigns().catch(() => {});
  }, [loadOwnDesigns]);

  useEffect(() => {
    if (!autoTotal) return;
    const f = Math.max(0, Number(fabricPrice) || 0);
    const s = Math.max(0, Number(stitchingCharges) || 0);
    setTotalPrice(String(Math.round((f + s) * 100) / 100));
  }, [fabricPrice, stitchingCharges, autoTotal]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDepartment('Womens');
    setCategoryName(DRESS_CATEGORIES[0]);
    setFabricType('');
    setFabricInfo('');
    setFabricAvailability('In Stock');
    setStitchingDetails('');
    setFabricPrice('1800');
    setStitchingCharges('1400');
    setTotalPrice('3200');
    setAutoTotal(true);
    setEstimatedDeliveryDays('10');
    setDescription('');
    setOtherDetails('');
    setCustomizationAvailable(true);
    setImages([]);
  };

  const startEdit = (d: TailorDesignRecord) => {
    setEditingId(d.id);
    setTitle(d.title);
    setDepartment(d.department);
    setCategoryName(d.categoryName || d.dressType || DRESS_CATEGORIES[0]);
    setFabricType(d.fabricType || '');
    setFabricInfo(d.fabricInfo || '');
    setFabricAvailability(d.fabricAvailability || 'In Stock');
    setStitchingDetails(d.stitchingDetails || '');
    setFabricPrice(String(d.fabricPrice ?? d.startingPrice ?? 0));
    setStitchingCharges(String(d.stitchingCharges ?? 0));
    const sum = (d.fabricPrice ?? d.startingPrice ?? 0) + (d.stitchingCharges ?? 0);
    setTotalPrice(String(d.totalPrice || sum));
    setAutoTotal(Math.abs((d.totalPrice || sum) - sum) < 0.01);
    setEstimatedDeliveryDays(String(d.estimatedDeliveryDays || 10));
    setDescription(d.description || '');
    setOtherDetails(d.otherDetails || '');
    setCustomizationAvailable(d.customizationAvailable);
    setImages(d.images || []);
    setMessage(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const nextUrls: string[] = [];
      for (let i = 0; i < Math.min(files.length, 8 - images.length); i++) {
        const file = files[i];
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image file.'));
          reader.readAsDataURL(file);
        });
        const uploaded = await apiRequest<{ url: string }>('/api/tailor/upload-image', {
          method: 'POST',
          token,
          body: { dataUrl, fileName: file.name },
        });
        nextUrls.push(uploaded.url);
      }
      setImages((prev) => [...prev, ...nextUrls].slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload design image.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);

    const payload = {
      title: title.trim(),
      department,
      categoryName: categoryName.trim(),
      dressType: categoryName.trim(),
      fabricType: fabricType.trim(),
      fabricInfo: fabricInfo.trim(),
      fabricAvailability: fabricAvailability.trim(),
      stitchingDetails: stitchingDetails.trim(),
      fabricPrice: Math.max(0, Number(fabricPrice) || 0),
      startingPrice: Math.max(0, Number(fabricPrice) || 0),
      stitchingCharges: Math.max(0, Number(stitchingCharges) || 0),
      totalPrice: Math.max(0, Number(totalPrice) || 0),
      estimatedDeliveryDays: Math.max(1, Math.round(Number(estimatedDeliveryDays) || 10)),
      description: description.trim(),
      otherDetails: otherDetails.trim(),
      customizationAvailable,
      images,
    };

    try {
      if (editingId) {
        await apiRequest<{ design: TailorDesignRecord }>(`/api/tailor/designs/${editingId}`, {
          method: 'PUT',
          token,
          body: payload,
        });
        setMessage('Design updated and submitted for Admin approval review.');
      } else {
        await apiRequest<{ design: TailorDesignRecord }>('/api/tailor/designs', {
          method: 'POST',
          token,
          body: payload,
        });
        setMessage('Design submitted! It will remain pending until approved by ZENZE Admin.');
      }
      resetForm();
      await Promise.all([loadOwnDesigns(), onDataUpdated?.()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save design.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (d: TailorDesignRecord) => {
    setTogglingId(d.id);
    setError(null);
    setMessage(null);
    try {
      await apiRequest<{ design: TailorDesignRecord }>(`/api/tailor/designs/${d.id}/status`, {
        method: 'PATCH',
        token,
        body: { isActive: !d.isActive },
      });
      setMessage(
        !d.isActive
          ? `"${d.title}" is now active${d.approvalStatus === 'approved' ? ' on Stitch My Dress.' : ' (awaiting Admin approval).'}`
          : `"${d.title}" has been deactivated and hidden from customers.`
      );
      await Promise.all([loadOwnDesigns(), onDataUpdated?.()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update design visibility.');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#57544F] dark:text-[#A39F97]">
            <Scissors className="w-3.5 h-3.5" />
            <span>Tailor Design Studio · {tailorName}</span>
          </div>
          <h2 className="font-display text-2xl font-semibold">Post & Manage Dress Designs</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Upload original dress designs with fabric, stitching, and quoted pricing. Every new or edited design remains pending until Admin approval.
          </p>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D]/40 text-[#166534] dark:text-[#BBF7D0] text-xs flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
          {error}
        </div>
      )}

      {/* Design Submission / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
          <h3 className="text-sm font-semibold">
            {editingId ? 'Edit Your Design Submission' : 'Post a New Dress Design'}
          </h3>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Status on submit: <strong>Pending Admin Approval</strong>
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs underline text-[#141413] dark:text-[#F5F3EE] cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Design Name / Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Charcoal Zari Silk Anarkali"
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Dress Category *</label>
            <select
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              {DRESS_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Department</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value as FashionDepartment)}
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="Womens">Women&apos;s Atelier</option>
              <option value="Mens">Men&apos;s Bespoke</option>
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Fabric / Cloth Type *</label>
            <input
              type="text"
              required
              value={fabricType}
              onChange={(e) => setFabricType(e.target.value)}
              placeholder="e.g. Pure Mulberry Silk / Organza"
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Fabric Availability</label>
            <select
              value={fabricAvailability}
              onChange={(e) => setFabricAvailability(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              {AVAILABILITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Est. Preparation Time (Days) *</label>
            <input
              type="number"
              min={1}
              max={180}
              required
              value={estimatedDeliveryDays}
              onChange={(e) => setEstimatedDeliveryDays(e.target.value)}
              className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium mb-1">Fabric Details (Weave, Lining, Care, Colourways)</label>
            <input
              type="text"
              value={fabricInfo}
              onChange={(e) => setFabricInfo(e.target.value)}
              placeholder="e.g. 120 GSM handloom silk with breathable cotton-silk inner lining; available in charcoal, ivory & wine"
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium mb-1">Stitching Details (Cut, Neckline, Sleeves, Finish) *</label>
            <textarea
              rows={2}
              required
              value={stitchingDetails}
              onChange={(e) => setStitchingDetails(e.target.value)}
              placeholder="e.g. 16-panel flared kali cut, concealed side zipper, padded bodice option, hand-finished hems"
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Fabric Price (₹, if included; 0 if customer supplies)</label>
            <input
              type="number"
              min={0}
              step="1"
              value={fabricPrice}
              onChange={(e) => setFabricPrice(e.target.value)}
              className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Stitching Price (₹) *</label>
            <input
              type="number"
              min={0}
              step="1"
              required
              value={stitchingCharges}
              onChange={(e) => setStitchingCharges(e.target.value)}
              className="w-full px-3 py-2 font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-medium">Total Quoted Price (₹) *</label>
              <label className="inline-flex items-center gap-1 text-[11px] text-[#6B6862] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoTotal}
                  onChange={(e) => setAutoTotal(e.target.checked)}
                />
                <span>Auto-sum</span>
              </label>
            </div>
            <input
              type="number"
              min={1}
              step="1"
              required
              value={totalPrice}
              onChange={(e) => {
                setAutoTotal(false);
                setTotalPrice(e.target.value);
              }}
              className="w-full px-3 py-2 font-mono-tabular font-semibold rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium mb-1">Design Description *</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the silhouette, occasion, craftsmanship, and fit highlights..."
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium mb-1">Other Relevant Details (Optional: care, trial fit, embroidery)</label>
            <input
              type="text"
              value={otherDetails}
              onChange={(e) => setOtherDetails(e.target.value)}
              placeholder="e.g. Dry clean only, includes 1 complimentary sleeve or hem adjustment"
              className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        {/* Multiple Design Photos */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#141413] dark:border-[#F5F3EE] cursor-pointer hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {uploading ? 'Uploading...' : `Upload Design Photos (${images.length}/8)`}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={uploading || images.length >= 8}
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={customizationAvailable}
                  onChange={(e) => setCustomizationAvailable(e.target.checked)}
                />
                <span>Custom measurements & colour variations supported</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving || uploading}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Submitting...' : editingId ? 'Save & Resubmit for Approval' : 'Submit Design for Approval'}</span>
            </button>
          </div>

          {images.length > 0 && (
            <div className="flex flex-wrap gap-2.5">
              {images.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="relative w-20 h-24 rounded-lg overflow-hidden border border-[#E8E4DC] dark:border-[#27272C] bg-[#EFECE6]"
                >
                  <SmartImage src={url} alt={`Design photo ${idx + 1}`} className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove photo"
                    className="absolute top-1 right-1 p-0.5 rounded-full bg-black/75 text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>

      {/* My Submitted Designs */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">My Submitted Dress Designs ({designs.length})</h3>
        </div>

        {loading ? (
          <div className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
            Loading your designs...
          </div>
        ) : designs.length === 0 ? (
          <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
            You have not posted any designs yet. Submit your first original dress design above for Admin review.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {designs.map((d) => (
              <div
                key={d.id}
                className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] flex flex-col sm:flex-row gap-4"
              >
                <div className="w-full sm:w-28 h-40 sm:h-36 rounded-lg overflow-hidden bg-[#EFECE6] dark:bg-[#1E1E24] shrink-0">
                  {d.images[0] ? (
                    <SmartImage src={d.images[0]} alt={d.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[11px] text-[#6B6862]">
                      No Photo
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-mono-tabular text-[#6B6862]">
                          {d.designCode} · {d.department} · {d.categoryName || d.dressType}
                        </p>
                        <h4 className="font-display text-lg font-semibold leading-tight">{d.title}</h4>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                            d.approvalStatus === 'approved'
                              ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                              : d.approvalStatus === 'rejected'
                                ? 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]'
                                : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]'
                          }`}
                        >
                          {d.approvalStatus}
                        </span>
                        {!d.isActive && (
                          <span className="px-2 py-0.5 rounded bg-[#E5E7EB] text-[#374151] dark:bg-[#27272C] dark:text-[#A39F97] text-[10px] font-semibold uppercase">
                            Inactive
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-[#6B6862] dark:text-[#A39F97] line-clamp-2">{d.description}</p>

                    <div className="text-[11px] text-[#57544F] dark:text-[#B5B0A8] space-y-0.5">
                      <div>
                        <strong>Fabric:</strong> {d.fabricType || 'Custom'} · {d.fabricAvailability}
                        {d.fabricInfo ? ` (${d.fabricInfo})` : ''}
                      </div>
                      {d.stitchingDetails && (
                        <div className="line-clamp-1">
                          <strong>Stitching:</strong> {d.stitchingDetails}
                        </div>
                      )}
                    </div>

                    {d.approvalNotes && (
                      <div className="p-2 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] text-[11px] border border-[#E8E4DC] dark:border-[#27272C]">
                        <strong>Admin Note:</strong> {d.approvalNotes}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#E8E4DC] dark:border-[#27272C] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-mono-tabular font-semibold">
                        Total {formatINR(d.totalPrice)}
                        <span className="text-[11px] font-normal text-[#6B6862] ml-1.5">
                          (Fabric {formatINR(d.fabricPrice)} + Stitch {formatINR(d.stitchingCharges)})
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#6B6862]">
                        <Clock className="w-3 h-3" />
                        <span>~{d.estimatedDeliveryDays} days prep · Updated {formatDate(d.updatedAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E8E4DC] dark:border-[#27272C] rounded-md text-[11px] font-medium cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={togglingId === d.id}
                        onClick={() => handleToggleActive(d)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E8E4DC] dark:border-[#27272C] rounded-md text-[11px] font-medium cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24] disabled:opacity-50"
                      >
                        {d.isActive ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        <span>{d.isActive ? 'Deactivate' : 'Activate'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

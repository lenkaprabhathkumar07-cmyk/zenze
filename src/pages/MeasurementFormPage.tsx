import React, { useEffect, useState } from 'react';
import { CheckCircle2, Ruler } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';

interface MeasurementOrderData {
  order: { id: number; orderNumber: string; customerName: string; orderStatus: string };
  items: Array<{ id: number; product_name: string; color_name: string; size_code: string }>;
  measurements: Array<Record<string, unknown>>;
  customizations: Array<Record<string, unknown>>;
}

export function MeasurementFormPage({ orderNumber }: { orderNumber: string }) {
  const { route, customerToken, navigate, goBack, showToast } = useStore();
  const tokenParam = new URLSearchParams(route.includes('?') ? route.slice(route.indexOf('?')) : '').get('token') || '';

  const [data, setData] = useState<MeasurementOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [sizeMode, setSizeMode] = useState<'standard' | 'custom'>('custom');
  const [standardSize, setStandardSize] = useState('M');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');
  const [shoulder, setShoulder] = useState('');
  const [sleeveLength, setSleeveLength] = useState('');
  const [dressLength, setDressLength] = useState('');
  const [neckDepth, setNeckDepth] = useState('');
  const [armhole, setArmhole] = useState('');
  const [otherMeasurements, setOtherMeasurements] = useState('');
  const [neckChange, setNeckChange] = useState('');
  const [sleeveChange, setSleeveChange] = useState('');
  const [lengthChange, setLengthChange] = useState('');
  const [fabricPreference, setFabricPreference] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setLoading(true);
    const query = tokenParam ? `?token=${encodeURIComponent(tokenParam)}` : '';
    apiRequest<MeasurementOrderData>(`/api/measurements/access/${encodeURIComponent(orderNumber)}${query}`, {
      token: customerToken,
    })
      .then((res) => {
        setData(res);
        const m = res.measurements[0];
        if (m) {
          setSizeMode(m.size_mode === 'standard' ? 'standard' : 'custom');
          setStandardSize(String(m.standard_size || 'M'));
          setChest(String(m.chest || ''));
          setWaist(String(m.waist || ''));
          setHips(String(m.hips || ''));
          setShoulder(String(m.shoulder || ''));
          setSleeveLength(String(m.sleeve_length || ''));
          setDressLength(String(m.dress_length || ''));
          setNeckDepth(String(m.neck_depth || ''));
          setArmhole(String(m.armhole || ''));
          setOtherMeasurements(String(m.other_measurements || ''));
        }
        const c = res.customizations[0];
        if (c) {
          setNeckChange(String(c.neck_change || ''));
          setSleeveChange(String(c.sleeve_change || ''));
          setLengthChange(String(c.length_change || ''));
          setFabricPreference(String(c.fabric_preference || ''));
          setSpecialInstructions(String(c.special_instructions || ''));
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load measurement form.'))
      .finally(() => setLoading(false));
  }, [orderNumber, tokenParam, customerToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.items[0]) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest(`/api/measurements/${encodeURIComponent(orderNumber)}`, {
        method: 'POST',
        token: customerToken,
        body: {
          token: tokenParam,
          orderItemId: data.items[0].id,
          sizeMode,
          standardSize,
          chest,
          waist,
          hips,
          shoulder,
          sleeveLength,
          dressLength,
          neckDepth,
          armhole,
          otherMeasurements,
          neckChange,
          sleeveChange,
          lengthChange,
          fabricPreference,
          specialInstructions,
        },
      });
      setSaved(true);
      showToast('Measurements and customization requests saved for our tailors.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit measurements.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="max-w-3xl mx-auto px-4 py-16 text-sm text-[#6B6862]">Loading secure measurement form...</div>;
  }

  if (error || !data) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-3xl font-semibold">Access Required</h1>
        <p className="text-sm text-[#6B6862]">{error || 'Please sign in or use the WhatsApp measurement link.'}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => goBack('/orders')}
            className="px-5 py-2.5 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-md cursor-pointer"
          >
            Go Back
          </button>
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="px-5 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
          >
            Go to My Orders
          </button>
        </div>
      </div>
    );
  }

  if (saved) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <div className="p-8 rounded-xl bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-[#16A34A] mx-auto" />
          <h1 className="font-display text-3xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Measurements Received
          </h1>
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
            Order <strong>{data.order.orderNumber}</strong> has been updated to <strong>Measurements Received</strong>. Our master tailors will review your proportions and begin stitching shortly.
          </p>
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="px-6 py-2.5 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
          >
            Track Order Progress
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="pb-6 border-b border-[#E8E4DC] dark:border-[#27272C] mb-6 sm:mb-8 space-y-1">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E]">
          <Ruler className="w-4 h-4" />
          <span>ZENZE Measurement Concierge</span>
        </div>
        <h1 className="font-display text-[clamp(1.5rem,3.5vw,2rem)] leading-[1.15] font-semibold text-[#141413] dark:text-[#F5F3EE] break-words">
          Measurements & Customizations · {data.order.orderNumber}
        </h1>
        {data.items[0] && (
          <p className="text-sm text-[#6B6862] dark:text-[#A39F97]">
            {data.items[0].product_name} · Colour: {data.items[0].color_name}
          </p>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-2 p-1 bg-[#EFECE6] dark:bg-[#1E1E24] rounded-lg w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setSizeMode('custom')}
            className={`min-h-[38px] px-4 py-2 text-xs font-medium rounded-md cursor-pointer ${
              sizeMode === 'custom'
                ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-sm'
                : 'text-[#6B6862]'
            }`}
          >
            Custom Body Measurements (inches)
          </button>
          <button
            type="button"
            onClick={() => setSizeMode('standard')}
            className={`min-h-[38px] px-4 py-2 text-xs font-medium rounded-md cursor-pointer ${
              sizeMode === 'standard'
                ? 'bg-[#FFFFFF] dark:bg-[#141413] text-[#141413] dark:text-[#F5F3EE] shadow-sm'
                : 'text-[#6B6862]'
            }`}
          >
            Standard Size (XS–XXL)
          </button>
        </div>

        {sizeMode === 'standard' ? (
          <div>
            <label className="block text-xs font-medium mb-2">Choose Standard Size</label>
            <div className="flex flex-wrap gap-2">
              {['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setStandardSize(sz)}
                  className={`px-5 py-2.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    standardSize === sz
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#F5F3EE] dark:text-[#141413]'
                      : 'border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {[
              ['Chest (in)', chest, setChest],
              ['Waist (in)', waist, setWaist],
              ['Hips (in)', hips, setHips],
              ['Shoulder (in)', shoulder, setShoulder],
              ['Sleeve Length (in)', sleeveLength, setSleeveLength],
              ['Dress Length (in)', dressLength, setDressLength],
              ['Neck Depth (in)', neckDepth, setNeckDepth],
              ['Armhole (in)', armhole, setArmhole],
            ].map(([label, val, setter]) => (
              <div key={String(label)}>
                <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                  {String(label)}
                </label>
                <input
                  type="text"
                  required
                  value={String(val)}
                  onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                  placeholder="e.g. 36"
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
            ))}
            <div className="min-[360px]:col-span-2 sm:col-span-4">
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Other Required Measurements (e.g. Trouser inseam, heel height, upper bust)
              </label>
              <input
                type="text"
                value={otherMeasurements}
                onChange={(e) => setOtherMeasurements(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] space-y-4">
          <h2 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
            Design Customization Requests
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Neck Design Changes
              </label>
              <input
                type="text"
                value={neckChange}
                onChange={(e) => setNeckChange(e.target.value)}
                placeholder="Keep original / Boat neck / Deep V"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Sleeve Changes
              </label>
              <input
                type="text"
                value={sleeveChange}
                onChange={(e) => setSleeveChange(e.target.value)}
                placeholder="Keep original / Elbow / Full sleeve"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Dress Length Changes
              </label>
              <input
                type="text"
                value={lengthChange}
                onChange={(e) => setLengthChange(e.target.value)}
                placeholder="Floor length with 3-inch heels"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Fabric / Lining Preference
              </label>
              <input
                type="text"
                value={fabricPreference}
                onChange={(e) => setFabricPreference(e.target.value)}
                placeholder="Soft mulmul / Satin lining"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#57544F] dark:text-[#B5B0A8] mb-1">
                Special Tailoring Instructions
              </label>
              <textarea
                rows={3}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Side zip placement, extra 1.5 inch seam allowance, padding preference..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full sm:w-auto min-h-[44px] px-6 py-3 text-sm font-medium bg-[#8C1D2F] text-white hover:bg-[#701625] rounded-lg cursor-pointer disabled:opacity-50"
        >
          {submitting ? 'Saving Measurements...' : 'Submit Measurements'}
        </button>
      </form>
    </div>
  );
}

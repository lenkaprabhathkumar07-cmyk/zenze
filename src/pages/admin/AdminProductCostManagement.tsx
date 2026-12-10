import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, Edit3, Search, ShieldCheck, X } from 'lucide-react';
import { SmartImage } from '../../components/SmartImage';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { Product, TaxRegistrationConfig } from '../../shared/types';

export function AdminProductCostManagement({
  adminToken,
  products,
  onDataUpdated,
}: {
  adminToken: string;
  products: Product[];
  onDataUpdated: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Storewide Optional Tax / GST Registration Settings
  const [taxConfig, setTaxConfig] = useState<TaxRegistrationConfig | null>(null);
  const [savingTax, setSavingTax] = useState(false);

  // Cost Sheet Form State
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [dressCost, setDressCost] = useState(150);
  const [fabricCost, setFabricCost] = useState(0);
  const [stitchingCost, setStitchingCost] = useState(0);
  const [designCost, setDesignCost] = useState(0);
  const [embroideryCost, setEmbroideryCost] = useState(0);
  const [customizationCost, setCustomizationCost] = useState(0);
  const [packagingExpense, setPackagingExpense] = useState(50);
  const [deliveryExpense, setDeliveryExpense] = useState(50);
  const [otherExpenses, setOtherExpenses] = useState(0);
  const [additionalMaterialCost, setAdditionalMaterialCost] = useState(0);
  const [companyCommission, setCompanyCommission] = useState(50);
  const [gstRate, setGstRate] = useState(0);
  const [gstMode, setGstMode] = useState<'exclusive' | 'inclusive'>('inclusive');
  const [sellingPrice, setSellingPrice] = useState(499);
  const [tasksEnabled, setTasksEnabled] = useState(false);
  const [taskCompletionPrice, setTaskCompletionPrice] = useState(0);

  useEffect(() => {
    apiRequest<{ taxConfig: TaxRegistrationConfig }>('/api/admin/tax-config', { token: adminToken })
      .then((res) => setTaxConfig(res.taxConfig))
      .catch(() => {});
  }, [adminToken]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        String(p.productCode || '').toLowerCase().includes(q) ||
        String(p.supplierName || '').toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
    );
  }, [products, query]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedId) || null,
    [products, selectedId]
  );

  const openEditor = (p: Product) => {
    const ap = p.adminPricing;
    setSelectedId(p.id);
    setSupplierName(p.supplierName || '');
    setSupplierContact(p.supplierContact || '');
    setDressCost(ap?.dressCost ?? 150);
    setFabricCost(ap?.fabricCost ?? 0);
    setStitchingCost(ap?.stitchingCost ?? 0);
    setDesignCost(ap?.designCost ?? 0);
    setEmbroideryCost(ap?.embroideryCost ?? 0);
    setCustomizationCost(ap?.customizationCost ?? 0);
    setPackagingExpense(ap?.packagingExpense ?? 50);
    setDeliveryExpense(ap?.deliveryExpense ?? 50);
    setOtherExpenses(ap?.otherExpenses ?? 0);
    setAdditionalMaterialCost(ap?.additionalMaterialCost ?? 0);
    setCompanyCommission(ap?.companyCommission ?? 50);
    setGstRate(ap?.gstRate ?? 0);
    setGstMode(ap?.gstMode ?? 'inclusive');
    setSellingPrice(ap?.sellingPrice ?? 499);
    setTasksEnabled(Boolean(p.tasksEnabled ?? ap?.tasksEnabled ?? false));
    setTaskCompletionPrice(p.taskCompletionPrice ?? ap?.taskCompletionPrice ?? 0);
    setMessage(null);
    setError(null);
  };

  const liveCalc = useMemo(() => {
    const totalProductCost =
      Number(dressCost) +
      Number(fabricCost) +
      Number(stitchingCost) +
      Number(designCost) +
      Number(embroideryCost) +
      Number(customizationCost);
    const totalAdditionalExpenses =
      Number(packagingExpense) +
      Number(deliveryExpense) +
      Number(otherExpenses) +
      Number(additionalMaterialCost);
    const totalCost = totalProductCost + totalAdditionalExpenses;
    const companyAllocation = Math.max(0, Number(companyCommission) || 0);
    const totalInternalCostWithAllocation = Math.round((totalCost + companyAllocation) * 100) / 100;
    const rate = Math.max(0, Number(gstRate) || 0);
    const sp = Math.max(0, Number(sellingPrice) || 0);
    const tp = Math.max(0, Number(taskCompletionPrice) || 0);
    const netExGst =
      gstMode === 'inclusive'
        ? rate > 0
          ? Math.round((sp / (1 + rate / 100)) * 100) / 100
          : sp
        : sp;
    const taskNetExGst =
      gstMode === 'inclusive'
        ? rate > 0
          ? Math.round((tp / (1 + rate / 100)) * 100) / 100
          : tp
        : tp;
    const gstAmount =
      gstMode === 'inclusive'
        ? Math.round((sp - netExGst) * 100) / 100
        : Math.round(((netExGst * rate) / 100) * 100) / 100;
    const finalSellingPrice =
      gstMode === 'inclusive' ? sp : Math.round((netExGst + gstAmount) * 100) / 100;
    const companyProfit = Math.round((netExGst - totalCost) * 100) / 100;
    const taskEstimatedBalance = Math.round((taskNetExGst - totalCost) * 100) / 100;
    return {
      totalProductCost,
      totalAdditionalExpenses,
      totalCost,
      companyAllocation,
      totalInternalCostWithAllocation,
      gstAmount,
      finalSellingPrice,
      companyProfit,
      taskEstimatedBalance,
    };
  }, [
    dressCost,
    fabricCost,
    stitchingCost,
    designCost,
    embroideryCost,
    customizationCost,
    packagingExpense,
    deliveryExpense,
    otherExpenses,
    additionalMaterialCost,
    companyCommission,
    gstRate,
    gstMode,
    sellingPrice,
    taskCompletionPrice,
  ]);

  const handleAutoPrice = () => {
    const targetNet = liveCalc.totalCost + Math.max(0, Number(companyCommission) || 0);
    const rate = Math.max(0, Number(gstRate) || 0);
    const nextSp =
      gstMode === 'inclusive' ? Math.round(targetNet * (1 + rate / 100)) : Math.round(targetNet);
    setSellingPrice(nextSp);
  };

  const handleSaveTaxConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taxConfig) return;
    setSavingTax(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ taxConfig: TaxRegistrationConfig }>('/api/admin/tax-config', {
        method: 'PUT',
        token: adminToken,
        body: taxConfig,
      });
      setTaxConfig(res.taxConfig);
      await onDataUpdated();
      setMessage(
        res.taxConfig.enableTaxCalculation
          ? `Storewide GST enabled at ${res.taxConfig.defaultGstRate}%.`
          : 'Storewide Tax / GST disabled (0% on customer checkout).'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tax configuration.');
    } finally {
      setSavingTax(false);
    }
  };

  const handleSaveCostSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    const numericTaskPrice = Math.max(0, Number(taskCompletionPrice) || 0);
    if (tasksEnabled) {
      if (!Number.isFinite(numericTaskPrice) || numericTaskPrice <= 0) {
        setError('Enter a valid Special Challenge Price (> ₹0) when Tasks & Games are enabled.');
        return;
      }
      if (numericTaskPrice >= liveCalc.finalSellingPrice) {
        setError('Special Challenge Price must be lower than the Normal Selling Price.');
        return;
      }
    }
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/admin/products/${selectedProduct.id}/costing`, {
        method: 'PUT',
        token: adminToken,
        body: {
          supplierName,
          supplierContact,
          dressCost,
          fabricCost,
          stitchingCost,
          designCost,
          embroideryCost,
          customizationCost,
          packagingExpense,
          deliveryExpense,
          otherExpenses,
          additionalMaterialCost,
          companyCommission,
          gstRate,
          gstMode,
          sellingPrice,
          tasksEnabled,
          taskCompletionPrice: tasksEnabled ? numericTaskPrice : null,
        },
      });
      await onDataUpdated();
      setMessage(`Cost breakdown saved for ${selectedProduct.name} (${selectedProduct.productCode}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save cost breakdown.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Product Cost Management</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Manage internal purchase costs, tailor charges, packaging, delivery expenses, GST rates, and net profit per product.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Product ID, name, supplier..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          />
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

      {selectedProduct && (
        <form
          onSubmit={handleSaveCostSheet}
          className="p-4 sm:p-6 rounded-xl border-2 border-[#8C1D2F]/30 bg-[#FFFFFF] dark:bg-[#16161A] space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="text-[11px] font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                {selectedProduct.productCode}
              </span>
              <h3 className="font-display text-xl font-semibold">{selectedProduct.name}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoPrice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] rounded-md cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Auto-Calc Price</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-2.5">
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono-tabular">
              <div>
                <span className="block text-[10px] text-[#6B6862]">Direct Internal Cost</span>
                <strong className="text-sm">{formatINR(liveCalc.totalCost)}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Company Allocation (Separate)</span>
                <strong className="text-sm">{formatINR(liveCalc.companyAllocation)}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Total Cost + Allocation</span>
                <strong className="text-sm">{formatINR(liveCalc.totalInternalCostWithAllocation)}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Normal Balance (Est.)</span>
                <strong className={`text-sm ${liveCalc.companyProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                  {formatINR(liveCalc.companyProfit)}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Task Balance (Est.)</span>
                {tasksEnabled ? (
                  <strong className={`text-sm ${liveCalc.taskEstimatedBalance >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                    {formatINR(liveCalc.taskEstimatedBalance)}
                  </strong>
                ) : (
                  <strong className="text-sm text-[#6B6862]">Disabled</strong>
                )}
              </div>
              <div>
                <span className="block text-[10px] text-[#6B6862]">Customer Prices</span>
                <strong className="text-sm text-[#8C1D2F] dark:text-[#E06D7E]">
                  {formatINR(liveCalc.finalSellingPrice)}
                  {tasksEnabled && ` / ${formatINR(Number(taskCompletionPrice) || 0)}`}
                </strong>
              </div>
            </div>
            <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
              Estimated balances before other applicable expenses and taxes (not guaranteed net profit).
            </p>
          </div>

          <div className="p-3.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#141413] dark:text-[#F5F3EE]">
                Apply Tasks &amp; Games?
              </span>
              <span className="text-[11px] font-medium text-[#6B6862]">
                {tasksEnabled ? 'YES – Enable Tasks & Games' : 'NO – Disable Tasks & Games'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setTasksEnabled(false)}
                className={`px-3 py-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                  !tasksEnabled
                    ? 'border-[#141413] bg-white dark:border-[#F5F3EE] dark:bg-[#16161A] font-semibold'
                    : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                }`}
              >
                <input type="radio" readOnly checked={!tasksEnabled} className="accent-[#141413]" />
                <span>NO – Disable Tasks &amp; Games</span>
              </button>
              <button
                type="button"
                onClick={() => setTasksEnabled(true)}
                className={`px-3 py-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                  tasksEnabled
                    ? 'border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold'
                    : 'border-[#E8E4DC] dark:border-[#27272C] opacity-75'
                }`}
              >
                <input type="radio" readOnly checked={tasksEnabled} className="accent-[#8C1D2F]" />
                <span>YES – Enable Tasks &amp; Games</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Supplier / Shop Name</label>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Supplier Contact</label>
              <input
                type="text"
                value={supplierContact}
                onChange={(e) => setSupplierContact(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            {[
              ['Wholesale / Dress Cost (₹)', dressCost, setDressCost],
              ['Fabric Cost (₹)', fabricCost, setFabricCost],
              ['Tailor / Stitching Cost (₹)', stitchingCost, setStitchingCost],
              ['Design Cost (₹)', designCost, setDesignCost],
              ['Embroidery Cost (₹)', embroideryCost, setEmbroideryCost],
              ['Customization Cost (₹)', customizationCost, setCustomizationCost],
              ['Packaging Cost (₹)', packagingExpense, setPackagingExpense],
              ['Delivery Cost (₹)', deliveryExpense, setDeliveryExpense],
              ['Other Expenses (₹)', otherExpenses, setOtherExpenses],
              ['Addl. Material Cost (₹)', additionalMaterialCost, setAdditionalMaterialCost],
              ['Company Allocation (₹)', companyCommission, setCompanyCommission],
              ['Normal Selling Price (₹)', sellingPrice, setSellingPrice],
            ].map(([label, val, setter]) => (
              <div key={String(label)}>
                <label className="block text-xs font-medium mb-1">{String(label)}</label>
                <input
                  type="number"
                  min={0}
                  value={Number(val)}
                  onChange={(e) => (setter as (v: number) => void)(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            ))}
            {tasksEnabled && (
              <div>
                <label className="block text-xs font-medium text-[#8C1D2F] dark:text-[#E06D7E] mb-1">
                  Special Challenge Price (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={Number(taskCompletionPrice)}
                  onChange={(e) => setTaskCompletionPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#8C1D2F] bg-[#FFF8F8] dark:bg-[#231518]"
                />
              </div>
            )}
            <div className="sm:col-span-2 lg:col-span-3 p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                <strong className="text-[#141413] dark:text-[#F5F3EE]">Optional Product Tax / GST</strong> — 0% by default. Only applies when storewide GST calculation is enabled below.
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Product GST Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  step="0.5"
                  value={gstRate}
                  onChange={(e) => setGstRate(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Tax Mode</label>
                <select
                  value={gstMode}
                  onChange={(e) => setGstMode(e.target.value as 'exclusive' | 'inclusive')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
                >
                  <option value="inclusive">Inclusive (inside price)</option>
                  <option value="exclusive">Exclusive (added on top)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Cost Sheet'}
            </button>
          </div>
        </form>
      )}

      {taxConfig && (
        <form
          onSubmit={handleSaveTaxConfig}
          className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#8C1D2F]" />
              <h3 className="font-semibold text-sm">Optional Tax / GST Registration Settings</h3>
            </div>
            <span className="text-[11px] text-[#6B6862]">
              {taxConfig.enableTaxCalculation ? `GST Active (${taxConfig.defaultGstRate}%)` : 'Disabled (0% on Customer Checkout)'}
            </span>
          </div>
          <p className="text-[11px] text-[#6B6862] dark:text-[#A39F97]">
            For GST-registered businesses only. Keep disabled if tax should not be calculated or shown on customer product and checkout screens.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="flex items-center gap-2 font-medium cursor-pointer pb-2">
              <input
                type="checkbox"
                checked={taxConfig.isGstRegistered}
                onChange={(e) =>
                  setTaxConfig({
                    ...taxConfig,
                    isGstRegistered: e.target.checked,
                    enableTaxCalculation: e.target.checked ? taxConfig.enableTaxCalculation : false,
                  })
                }
              />
              <span>Business is GST Registered</span>
            </label>
            <label className="flex items-center gap-2 font-medium cursor-pointer pb-2">
              <input
                type="checkbox"
                disabled={!taxConfig.isGstRegistered}
                checked={taxConfig.enableTaxCalculation}
                onChange={(e) =>
                  setTaxConfig({
                    ...taxConfig,
                    enableTaxCalculation: taxConfig.isGstRegistered && e.target.checked,
                  })
                }
              />
              <span>Enable Customer GST Calculation</span>
            </label>
            <div>
              <label className="block text-[11px] text-[#6B6862] mb-1">GSTIN (Optional)</label>
              <input
                type="text"
                disabled={!taxConfig.isGstRegistered}
                value={taxConfig.gstin}
                onChange={(e) => setTaxConfig({ ...taxConfig, gstin: e.target.value.toUpperCase() })}
                placeholder="27ABCDE1234F1Z5"
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] text-[#6B6862] mb-1">Default GST (%)</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  step="0.5"
                  disabled={!taxConfig.enableTaxCalculation}
                  value={taxConfig.defaultGstRate}
                  onChange={(e) => setTaxConfig({ ...taxConfig, defaultGstRate: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <button
                type="submit"
                disabled={savingTax}
                className="px-3.5 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded cursor-pointer disabled:opacity-50"
              >
                {savingTax ? 'Saving...' : 'Save Tax Settings'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
        <table className="w-full min-w-[920px] text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
              <th className="py-2 pr-3">Product ID</th>
              <th className="py-2 pr-3">Product</th>
              <th className="py-2 pr-3">Direct Cost</th>
              <th className="py-2 pr-3">Allocation</th>
              <th className="py-2 pr-3">GST</th>
              <th className="py-2 pr-3">Normal / Task Balance</th>
              <th className="py-2 pr-3">Normal / Task Price</th>
              <th className="py-2 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
            {filteredProducts.map((p) => {
              const ap = p.adminPricing;
              const directCost = ap?.directOperatingCost ?? ((ap?.totalProductCost ?? 0) + (ap?.totalAdditionalExpenses ?? 0));
              const alloc = ap?.companyCommission ?? 0;
              const normalBal = ap?.normalEstimatedBalance ?? ap?.companyProfit ?? 0;
              const hasTasks = Boolean(p.tasksEnabled && (p.taskCompletionPrice ?? ap?.taskCompletionPrice) != null);
              const taskPriceVal = p.taskCompletionPrice ?? ap?.taskCompletionPrice ?? 0;
              const taskBal = ap?.taskEstimatedBalance ?? Math.round((taskPriceVal - directCost) * 100) / 100;
              const normalPriceVal = ap?.finalSellingPrice ?? ap?.sellingPrice ?? 499;
              return (
                <tr key={p.id}>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold">{p.productCode || `ZKP-${p.id}`}</td>
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-10 rounded overflow-hidden shrink-0 bg-[#EFECE6] dark:bg-[#1E1E24]">
                        <SmartImage
                          src={p.variants[0]?.images[0] || p.primaryImages[0]}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-[10px] text-[#6B6862]">Stock: {p.totalStockQty ?? 0}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular">{formatINR(directCost)}</td>
                  <td className="py-3 pr-3 font-mono-tabular">{formatINR(alloc)}</td>
                  <td className="py-3 pr-3 font-mono-tabular">
                    {ap?.gstRate ?? 0}% ({formatINR(ap?.gstAmount ?? 0)})
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold">
                    <span className={normalBal >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                      {formatINR(normalBal)}
                    </span>
                    {' / '}
                    {hasTasks ? (
                      <span className={taskBal >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                        {formatINR(taskBal)}
                      </span>
                    ) : (
                      <span className="text-[#6B6862] font-normal">Disabled</span>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold">
                    {formatINR(normalPriceVal)} / {hasTasks ? formatINR(taskPriceVal) : <span className="text-[#6B6862] font-normal">Disabled</span>}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openEditor(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Cost Sheet</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

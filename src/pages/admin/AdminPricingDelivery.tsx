import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatINR } from '../../lib/format';
import type { DeliverySettings, PricingRule, Product, WebsiteSettings } from '../../shared/types';

export function AdminPricingDelivery({
  section,
  adminToken,
  products,
  onDataUpdated,
}: {
  section: 'pricing' | 'discounts' | 'delivery' | 'settings';
  adminToken: string;
  products: Product[];
  onDataUpdated: () => Promise<void>;
}) {
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [deliveryList, setDeliveryList] = useState<DeliverySettings[]>([]);
  const [webSettings, setWebSettings] = useState<WebsiteSettings | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleType, setNewRuleType] = useState<PricingRule['ruleType']>('custom');
  const [newChargeName, setNewChargeName] = useState('');
  const [newCalcMode, setNewCalcMode] = useState<'flat' | 'percent'>('flat');
  const [newAmount, setNewAmount] = useState(0);
  const [newAppliesTo, setNewAppliesTo] = useState<'all' | 'ready_to_ship' | 'custom_stitching'>('all');

  const loadAll = async () => {
    const [rRes, dRes, sRes] = await Promise.all([
      apiRequest<{ rules: PricingRule[] }>('/api/admin/pricing-rules', { token: adminToken }),
      apiRequest<{ settings: DeliverySettings[] }>('/api/admin/delivery-settings', { token: adminToken }),
      apiRequest<{ settings: WebsiteSettings }>('/api/admin/settings', { token: adminToken }),
    ]);
    setRules(rRes.rules);
    setDeliveryList(dRes.settings);
    setWebSettings(sRes.settings);
  };

  useEffect(() => {
    loadAll().catch(() => {});
  }, [adminToken]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleToggleRule = async (rule: PricingRule) => {
    await apiRequest(`/api/admin/pricing-rules/${rule.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { isEnabled: !rule.isEnabled },
    });
    await loadAll();
    await onDataUpdated();
    flash(`Updated "${rule.ruleName}".`);
  };

  const handleUpdateRuleAmount = async (rule: PricingRule, amount: number) => {
    await apiRequest(`/api/admin/pricing-rules/${rule.id}`, {
      method: 'PUT',
      token: adminToken,
      body: { amount },
    });
    await loadAll();
    await onDataUpdated();
    flash(`Saved amount for "${rule.ruleName}".`);
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/admin/pricing-rules', {
      method: 'POST',
      token: adminToken,
      body: {
        ruleName: newRuleName,
        ruleType: section === 'discounts' ? 'discount' : newRuleType,
        chargeName: newChargeName || newRuleName,
        calcMode: newCalcMode,
        amount: newAmount,
        appliesTo: newAppliesTo,
      },
    });
    setNewRuleName('');
    setNewChargeName('');
    setNewAmount(0);
    await loadAll();
    await onDataUpdated();
    flash('Added new pricing rule.');
  };

  const handleDeleteRule = async (id: number) => {
    await apiRequest(`/api/admin/pricing-rules/${id}`, { method: 'DELETE', token: adminToken });
    await loadAll();
    await onDataUpdated();
  };

  const handleQuickProductPriceUpdate = async (p: Product, newSellingPrice: number, newAdvPct: number) => {
    await apiRequest(`/api/admin/products/${p.id}`, {
      method: 'PUT',
      token: adminToken,
      body: {
        advancePercentage: newAdvPct,
        pricing: {
          ...p.adminPricing,
          sellingPrice: newSellingPrice,
        },
      },
    });
    await onDataUpdated();
    flash(`Updated price for ${p.name}.`);
  };

  const handleSaveDelivery = async (d: DeliverySettings) => {
    await apiRequest(`/api/admin/delivery-settings/${d.id}`, {
      method: 'PUT',
      token: adminToken,
      body: d,
    });
    await loadAll();
    await onDataUpdated();
    flash('Delivery settings saved.');
  };

  const handleSaveWebSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!webSettings) return;
    await apiRequest('/api/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: webSettings,
    });
    await onDataUpdated();
    flash('Website settings updated.');
  };

  return (
    <div className="space-y-8">
      {statusMsg && (
        <div className="p-3 rounded-lg bg-[#DCFCE7] dark:bg-[#14532D] text-[#166534] dark:text-[#BBF7D0] text-xs font-medium">
          {statusMsg}
        </div>
      )}

      {(section === 'pricing' || section === 'discounts') && (
        <>
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                {section === 'discounts' ? 'Discounts & Offers Control' : 'Pricing & Charges Management'}
              </h2>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Configure global packaging, convenience, urgent stitching, tax, discounts, and custom charges. Product-level overrides automatically take priority.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                    <th className="py-2.5 pr-4">Rule / Charge Name</th>
                    <th className="py-2.5 pr-4">Type</th>
                    <th className="py-2.5 pr-4">Applies To</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                  {rules
                    .filter((r) => (section === 'discounts' ? r.ruleType === 'discount' : true))
                    .map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 pr-4 font-medium">{r.chargeName}</td>
                        <td className="py-3 pr-4 text-[#6B6862]">{r.ruleType}</td>
                        <td className="py-3 pr-4 text-[#6B6862]">{r.appliesTo}</td>
                        <td className="py-3 pr-4">
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              defaultValue={r.amount}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val !== r.amount) handleUpdateRuleAmount(r, val);
                              }}
                              className="w-24 px-2 py-1 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                            />
                            <span>{r.calcMode === 'percent' ? '%' : '₹'}</span>
                          </div>
                        </td>
                        <td className="py-3 pr-4">
                          <button
                            type="button"
                            onClick={() => handleToggleRule(r)}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              r.isEnabled
                                ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                                : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                            }`}
                          >
                            {r.isEnabled ? 'Enabled' : 'Disabled'}
                          </button>
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(r.id)}
                            className="p-1.5 text-[#DC2626] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleAddRule} className="pt-4 border-t border-[#E8E4DC] dark:border-[#27272C] grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-[#6B6862] mb-1">New Rule / Charge Name</label>
                <input
                  type="text"
                  required
                  value={newRuleName}
                  onChange={(e) => {
                    setNewRuleName(e.target.value);
                    setNewChargeName(e.target.value);
                  }}
                  placeholder={section === 'discounts' ? 'Festive 10% Offer' : 'Alteration / Special Handling'}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              {section !== 'discounts' && (
                <div>
                  <label className="block text-[11px] text-[#6B6862] mb-1">Category</label>
                  <select
                    value={newRuleType}
                    onChange={(e) => setNewRuleType(e.target.value as PricingRule['ruleType'])}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  >
                    <option value="packaging">Packaging</option>
                    <option value="premium_packaging">Premium Packaging</option>
                    <option value="convenience">Convenience</option>
                    <option value="customization">Customization</option>
                    <option value="alteration">Alteration</option>
                    <option value="urgent_stitching">Urgent Stitching</option>
                    <option value="tax">Tax</option>
                    <option value="custom">Custom Charge</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] text-[#6B6862] mb-1">Mode</label>
                <select
                  value={newCalcMode}
                  onChange={(e) => setNewCalcMode(e.target.value as 'flat' | 'percent')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                >
                  <option value="flat">Flat ₹</option>
                  <option value="percent">Percent %</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#6B6862] mb-1">Amount</label>
                <input
                  type="number"
                  required
                  value={newAmount}
                  onChange={(e) => setNewAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1 px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Rule</span>
                </button>
              </div>
            </form>
          </div>

          {/* Product-Specific Live Price & Advance Table */}
          <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4">
            <h3 className="text-sm font-semibold">Product-Specific Selling Prices & Advance Percentages</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                    <th className="py-2 pr-4">Dress</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Internal Cost</th>
                    <th className="py-2 pr-4">Selling Price (₹)</th>
                    <th className="py-2 pr-4">Final Customer Total</th>
                    <th className="py-2 pr-4">Advance %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60 font-mono-tabular">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 pr-4 font-sans font-medium">{p.name}</td>
                      <td className="py-3 pr-4 font-sans text-[#6B6862]">
                        {p.productType === 'custom_stitching' ? 'Custom' : 'Ready'}
                      </td>
                      <td className="py-3 pr-4">{formatINR(p.adminPricing?.internalTotalCost || 0)}</td>
                      <td className="py-3 pr-4">
                        <input
                          type="number"
                          defaultValue={p.adminPricing?.sellingPrice || 0}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val !== p.adminPricing?.sellingPrice) {
                              handleQuickProductPriceUpdate(p, val, p.advancePercentage);
                            }
                          }}
                          className="w-24 px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        />
                      </td>
                      <td className="py-3 pr-4 font-semibold">{formatINR(p.priceBreakdown.unitTotal)}</td>
                      <td className="py-3 pr-4">
                        {p.productType === 'custom_stitching' ? (
                          <input
                            type="number"
                            min={20}
                            max={40}
                            defaultValue={p.advancePercentage}
                            onBlur={(e) => {
                              const val = Math.min(40, Math.max(20, Number(e.target.value)));
                              if (val !== p.advancePercentage) {
                                handleQuickProductPriceUpdate(p, p.adminPricing?.sellingPrice || 0, val);
                              }
                            }}
                            className="w-16 px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          />
                        ) : (
                          '100%'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {section === 'delivery' && (
        <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold">Delivery Charge Settings</h2>
            <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
              Configure base delivery fee, distance-based pricing, express courier, special handling, and free delivery thresholds.
            </p>
          </div>
          {deliveryList.map((d) => (
            <div key={d.id} className="p-4 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold">{d.categoryName || 'Global Default'}</span>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={d.distanceEnabled}
                    onChange={(e) =>
                      setDeliveryList((prev) =>
                        prev.map((item) => (item.id === d.id ? { ...item, distanceEnabled: e.target.checked } : item))
                      )
                    }
                  />
                  <span>Enable Distance Rate / km</span>
                </label>
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                {[
                  ['Base Delivery (₹)', 'baseCharge'],
                  ['Distance Rate (₹/km)', 'distanceRatePerKm'],
                  ['Express Delivery (₹)', 'expressCharge'],
                  ['Special Handling (₹)', 'specialHandlingCharge'],
                  ['Free Threshold (₹)', 'freeDeliveryThreshold'],
                ].map(([label, field]) => (
                  <div key={field}>
                    <label className="block text-[11px] text-[#6B6862] mb-1">{label}</label>
                    <input
                      type="number"
                      value={Number(d[field as keyof DeliverySettings])}
                      onChange={(e) =>
                        setDeliveryList((prev) =>
                          prev.map((item) =>
                            item.id === d.id ? { ...item, [field]: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-full px-3 py-2 font-mono-tabular rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleSaveDelivery(d)}
                className="px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-md cursor-pointer"
              >
                Save Delivery Configuration
              </button>
            </div>
          ))}
        </div>
      )}

      {section === 'settings' && webSettings && (
        <form
          onSubmit={handleSaveWebSettings}
          className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-5"
        >
          <h2 className="font-display text-2xl font-semibold">Website Settings</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium mb-1">Tagline</label>
              <input
                type="text"
                value={webSettings.tagline}
                onChange={(e) => setWebSettings({ ...webSettings, tagline: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Announcement Bar Text</label>
              <input
                type="text"
                value={webSettings.announcementText}
                onChange={(e) => setWebSettings({ ...webSettings, announcementText: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Hero Headline</label>
              <input
                type="text"
                value={webSettings.heroTitle}
                onChange={(e) => setWebSettings({ ...webSettings, heroTitle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Hero Subtitle</label>
              <input
                type="text"
                value={webSettings.heroSubtitle}
                onChange={(e) => setWebSettings({ ...webSettings, heroSubtitle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Support Email</label>
              <input
                type="email"
                value={webSettings.supportEmail}
                onChange={(e) => setWebSettings({ ...webSettings, supportEmail: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Support Phone</label>
              <input
                type="text"
                value={webSettings.supportPhone}
                onChange={(e) => setWebSettings({ ...webSettings, supportPhone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-medium bg-[#8C1D2F] text-white rounded-md cursor-pointer"
          >
            Save Website Settings
          </button>
        </form>
      )}
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, MapPin, Navigation, RefreshCw, Trash2, X } from 'lucide-react';
import { AdminDeliveryMapCard } from '../../components/AdminDeliveryMapCard';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import {
  buildGoogleMapsDirectionsUrl,
  formatDeliveryCoordinates,
  getGoogleMapsOpenUrl,
} from '../../shared/checkoutValidation';
import { MANUAL_ORDER_STATUSES, type Category, type Product } from '../../shared/types';

export type AdminOperationsSection =
  | 'categories'
  | 'customers'
  | 'orders'
  | 'customizations'
  | 'measurements'
  | 'whatsapp'
  | 'payments'
  | 'advance_payments'
  | 'remaining_balances'
  | 'refunds'
  | 'reports';

const READY_STATUSES: readonly string[] = MANUAL_ORDER_STATUSES;

const CUSTOM_STATUSES: readonly string[] = MANUAL_ORDER_STATUSES;

export function AdminOperations({
  section,
  adminToken,
  categories,
  products,
  onCategoriesUpdated,
}: {
  section: AdminOperationsSection;
  adminToken: string;
  categories: Category[];
  products: Product[];
  onCategoriesUpdated: () => Promise<void>;
}) {
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [measurements, setMeasurements] = useState<Array<Record<string, unknown>>>([]);
  const [customizations, setCustomizations] = useState<Array<Record<string, unknown>>>([]);
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [waConfigured, setWaConfigured] = useState(false);
  const [payments, setPayments] = useState<Array<Record<string, unknown>>>([]);
  const [refunds, setRefunds] = useState<Array<Record<string, unknown>>>([]);
  const [catName, setCatName] = useState('');
  const [catSection, setCatSection] = useState<'Womens' | 'Mens' | 'Kids' | 'Traditional' | 'Special'>('Womens');
  const [catDesc, setCatDesc] = useState('');
  const [catImageUrl, setCatImageUrl] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [selectedMapOrder, setSelectedMapOrder] = useState<Record<string, unknown> | null>(null);

  const loadSectionData = useCallback(async () => {
    if (section === 'orders' || section === 'remaining_balances' || section === 'reports') {
      const res = await apiRequest<{ orders: Array<Record<string, unknown>> }>('/api/admin/orders', {
        token: adminToken,
      });
      setOrders(res.orders);
    }
    if (section === 'customers') {
      const res = await apiRequest<{ customers: Array<Record<string, unknown>> }>('/api/admin/customers', {
        token: adminToken,
      });
      setCustomers(res.customers);
    }
    if (section === 'measurements') {
      const res = await apiRequest<{ measurements: Array<Record<string, unknown>> }>('/api/admin/measurements', {
        token: adminToken,
      });
      setMeasurements(res.measurements);
    }
    if (section === 'customizations') {
      const res = await apiRequest<{ customizations: Array<Record<string, unknown>> }>('/api/admin/customizations', {
        token: adminToken,
      });
      setCustomizations(res.customizations);
    }
    if (section === 'whatsapp') {
      const res = await apiRequest<{
        notifications: Array<Record<string, unknown>>;
        config: { isConfigured: boolean };
      }>('/api/admin/notifications', { token: adminToken });
      setNotifications(res.notifications);
      setWaConfigured(res.config.isConfigured);
    }
    if (section === 'payments' || section === 'advance_payments') {
      const res = await apiRequest<{ payments: Array<Record<string, unknown>> }>('/api/admin/payments', {
        token: adminToken,
      });
      setPayments(res.payments);
    }
    if (section === 'refunds') {
      const res = await apiRequest<{ refunds: Array<Record<string, unknown>> }>('/api/admin/refunds', {
        token: adminToken,
      });
      setRefunds(res.refunds);
    }
  }, [section, adminToken]);

  useEffect(() => {
    loadSectionData().catch(() => {});
  }, [loadSectionData]);

  const flash = (text: string) => {
    setMsg(text);
    setTimeout(() => setMsg(null), 3000);
  };

  if (section === 'categories') {
    const handleAddCat = async (e: React.FormEvent) => {
      e.preventDefault();
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        token: adminToken,
        body: { name: catName, parentSection: catSection, description: catDesc, imageUrl: catImageUrl },
      });
      setCatName('');
      setCatDesc('');
      setCatImageUrl('');
      await onCategoriesUpdated();
      flash('Category created.');
    };
    const handleDeleteCat = async (id: number) => {
      try {
        await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE', token: adminToken });
        await onCategoriesUpdated();
      } catch (err) {
        flash(err instanceof Error ? err.message : 'Cannot delete category.');
      }
    };

    return (
      <div className="space-y-6">
        {msg && <div className="p-3 rounded-lg bg-[#DCFCE7] text-[#166534] text-xs">{msg}</div>}
        <form onSubmit={handleAddCat} className="p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Category Name</label>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Couture Sarees"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <select
              value={catSection}
              onChange={(e) => setCatSection(e.target.value as 'Womens' | 'Mens' | 'Kids' | 'Traditional' | 'Special')}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="Womens">Women's Fashion</option>
              <option value="Mens">Men's Fashion</option>
              <option value="Kids">Kids Fashion</option>
              <option value="Traditional">Traditional Wear</option>
              <option value="Special">Special Collections</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Shortcut Image URL</label>
            <input
              type="text"
              value={catImageUrl}
              onChange={(e) => setCatImageUrl(e.target.value)}
              placeholder="/uploads/... (optional)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer">
            Add Category
          </button>
        </form>

        <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 pr-3 font-medium">{c.name}</td>
                    <td className="py-3 pr-3 text-[#6B6862]">{c.parentSection}</td>
                    <td className="py-3 pr-3 text-[#6B6862]">{c.description}</td>
                    <td className="py-3 text-right">
                      <button type="button" onClick={() => handleDeleteCat(c.id)} className="text-[#DC2626] p-1 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'customers') {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">Registered Customers</h2>
        {customers.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No customers registered yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Phone</th>
                  <th className="py-2 pr-4">Orders</th>
                  <th className="py-2 pr-4">Total Spent</th>
                  <th className="py-2">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {customers.map((c) => (
                  <tr key={String(c.id)}>
                    <td className="py-3 pr-4 font-medium">{String(c.name)}</td>
                    <td className="py-3 pr-4">{String(c.email)}</td>
                    <td className="py-3 pr-4 font-mono-tabular">{String(c.phone || '—')}</td>
                    <td className="py-3 pr-4 font-mono-tabular">{Number(c.orders_count)}</td>
                    <td className="py-3 pr-4 font-mono-tabular font-semibold">{formatINR(Number(c.total_spent))}</td>
                    <td className="py-3 text-[#6B6862]">{formatDate(String(c.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (section === 'orders' || section === 'remaining_balances') {
    const filtered =
      section === 'remaining_balances'
        ? orders.filter((o) => Number(o.remaining_balance) > 0)
        : orders;

    const handleStatusChange = async (orderId: number, orderStatus: string, paymentStatus?: string) => {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PUT',
        token: adminToken,
        body: { orderStatus, paymentStatus },
      });
      await loadSectionData();
      flash(paymentStatus ? 'Order & payment status updated.' : 'Order status updated.');
    };

    return (
      <div className="space-y-4">
        {msg && <div className="p-3 rounded-lg bg-[#DCFCE7] text-[#166534] text-xs">{msg}</div>}
        <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">
            {section === 'remaining_balances' ? 'Orders with Remaining Balance' : 'All Customer Orders'}
          </h2>
          {filtered.length === 0 ? (
            <p className="text-xs text-[#6B6862]">No orders in this view yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-4">Order ID</th>
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Items &amp; Selected Colour</th>
                  <th className="py-2 pr-4">Type</th>
                  <th className="py-2 pr-4">Total</th>
                  <th className="py-2 pr-4">Paid</th>
                  <th className="py-2 pr-4">Balance</th>
                  <th className="py-2 pr-4">Payment</th>
                  <th className="py-2">Order Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {filtered.map((o) => {
                  const isCustom = o.product_type_summary !== 'ready_to_ship';
                  const opts = isCustom ? CUSTOM_STATUSES : READY_STATUSES;
                  const items = Array.isArray(o.items) ? (o.items as Array<Record<string, unknown>>) : [];
                  return (
                    <tr key={String(o.id)}>
                      <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(o.order_number)}</td>
                      <td className="py-3 pr-4">
                        <div className="font-medium">{String(o.customer_name)}</div>
                        <div className="text-[11px] text-[#6B6862]">{String(o.customer_phone)}</div>
                        {Boolean(o.deliveryAddress && typeof o.deliveryAddress === 'object') && (() => {
                          const addr = o.deliveryAddress as Record<string, unknown>;
                          const line = [
                            addr.houseFlatNumber || addr.line1,
                            addr.streetArea || addr.line2,
                            addr.city,
                            addr.state,
                            addr.postalCode,
                          ]
                            .map((v) => String(v || '').trim())
                            .filter(Boolean)
                            .join(', ');
                          return line ? (
                            <div className="text-[10px] text-[#6B6862] max-w-[220px] mt-0.5 break-words">
                              {line}
                            </div>
                          ) : null;
                        })()}
                        {Boolean(
                          o.pickupLocationCoordinates ||
                            (o.deliveryAddress as Record<string, unknown> | undefined)?.pickupLocationCoordinates
                        ) && (() => {
                          const coords = String(
                            o.pickupLocationCoordinates ||
                              (o.deliveryAddress as Record<string, unknown> | undefined)
                                ?.pickupLocationCoordinates ||
                              ''
                          ).trim();
                          const mapsUrl = getGoogleMapsOpenUrl(coords);
                          return (
                            <div className="text-[10px] text-[#8C1D2F] dark:text-[#E06D7E] max-w-[220px] mt-0.5 break-all">
                              Pickup: {coords}{' '}
                              {mapsUrl && (
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline font-medium"
                                >
                                  (Map)
                                </a>
                              )}
                            </div>
                          );
                        })()}
                        {(() => {
                          const addrObj =
                            o.deliveryAddress && typeof o.deliveryAddress === 'object'
                              ? (o.deliveryAddress as Record<string, unknown>)
                              : {};
                          const rawLat = o.deliveryLatitude ?? o.delivery_latitude ?? addrObj.deliveryLatitude;
                          const rawLng = o.deliveryLongitude ?? o.delivery_longitude ?? addrObj.deliveryLongitude;
                          const hasGps =
                            rawLat != null &&
                            rawLng != null &&
                            Number.isFinite(Number(rawLat)) &&
                            Number.isFinite(Number(rawLng)) &&
                            !(Number(rawLat) === 0 && Number(rawLng) === 0);
                          if (!hasGps) return null;
                          const latNum = Number(rawLat);
                          const lngNum = Number(rawLng);
                          const navUrl = buildGoogleMapsDirectionsUrl(latNum, lngNum);
                          return (
                            <div className="mt-1 space-y-1 text-[10px]">
                              <div className="font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E] flex items-center gap-1">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span>{formatDeliveryCoordinates(latNum, lngNum)}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {navUrl && (
                                  <a
                                    href={navUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#8C1D2F] hover:bg-[#701625] text-white font-medium"
                                  >
                                    <Navigation className="w-2.5 h-2.5" />
                                    <span>Navigate to Customer</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedMapOrder(o)}
                                  className="px-1.5 py-0.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] font-medium cursor-pointer"
                                >
                                  View Map
                                </button>
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="space-y-1.5">
                          {items.map((it, idx) => (
                            <div key={String(it.id ?? idx)} className="flex items-center gap-2">
                              {Boolean(it.color_image_url) && (
                                <img
                                  src={String(it.color_image_url)}
                                  alt={String(it.product_name || 'Garment')}
                                  className="w-7 h-9 rounded object-cover shrink-0 border border-[#E8E4DC] dark:border-[#27272C]"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-medium text-[#141413] dark:text-[#F5F3EE] truncate max-w-[180px]">
                                  {String(it.product_name || '')}
                                </div>
                                <div className="flex items-center gap-1 text-[11px] text-[#6B6862] dark:text-[#A39F97]">
                                  {Boolean(it.color_hex) && (
                                    <span
                                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                      style={{ backgroundColor: String(it.color_hex) }}
                                    />
                                  )}
                                  <span>{String(it.color_name || '')}</span>
                                  <span>· {String(it.size_code || '')}</span>
                                  <span>× {Number(it.quantity || 1)}</span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pr-4">{isCustom ? 'Custom-Stitching' : 'Ready-to-Ship'}</td>
                      <td className="py-3 pr-4 font-mono-tabular">{formatINR(Number(o.total_amount))}</td>
                      <td className="py-3 pr-4 font-mono-tabular text-[#16A34A]">{formatINR(Number(o.amount_paid))}</td>
                      <td className="py-3 pr-4 font-mono-tabular text-[#8C1D2F] dark:text-[#E06D7E]">
                        {formatINR(Number(o.remaining_balance))}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`Payment status for ${String(o.order_number)}`}
                            value={String(o.payment_status)}
                            onChange={(e) =>
                              handleStatusChange(Number(o.id), String(o.order_status), e.target.value)
                            }
                            className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                          >
                            {!['pending', 'paid', 'partially_refunded', 'refunded', 'failed'].includes(
                              String(o.payment_status)
                            ) && (
                              <option value={String(o.payment_status)}>{String(o.payment_status)}</option>
                            )}
                            {['pending', 'paid', 'partially_refunded', 'refunded', 'failed'].map((ps) => (
                              <option key={ps} value={ps}>
                                COD · {ps}
                              </option>
                            ))}
                          </select>
                          {String(o.payment_status) === 'pending' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleStatusChange(Number(o.id), String(o.order_status), 'paid')
                              }
                              className="px-2 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-medium cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3">
                        <select
                          value={String(o.order_status)}
                          onChange={(e) => handleStatusChange(Number(o.id), e.target.value)}
                          className="px-2.5 py-1.5 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                        >
                          {!opts.includes(String(o.order_status)) && (
                            <option value={String(o.order_status)}>{String(o.order_status)}</option>
                          )}
                          {opts.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              </table>
            </div>
          )}
        </div>
        {selectedMapOrder && (() => {
          const addrObj =
            selectedMapOrder.deliveryAddress && typeof selectedMapOrder.deliveryAddress === 'object'
              ? (selectedMapOrder.deliveryAddress as Record<string, unknown>)
              : {};
          const lines = [
            addrObj.houseFlatNumber || addrObj.line1,
            addrObj.streetArea || addrObj.line2,
            [addrObj.city, addrObj.state, addrObj.postalCode].filter(Boolean).join(', '),
          ]
            .map((v) => String(v || '').trim())
            .filter(Boolean);
          const lat = Number(
            selectedMapOrder.deliveryLatitude ??
              selectedMapOrder.delivery_latitude ??
              addrObj.deliveryLatitude
          );
          const lng = Number(
            selectedMapOrder.deliveryLongitude ??
              selectedMapOrder.delivery_longitude ??
              addrObj.deliveryLongitude
          );
          return (
            <div
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
              onClick={() => setSelectedMapOrder(null)}
              role="dialog"
              aria-modal="true"
              aria-label={`Delivery map for order ${String(selectedMapOrder.order_number)}`}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-2xl rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#141418] p-4 sm:p-5 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[#141413] dark:text-[#F5F3EE]">
                    Order #{String(selectedMapOrder.order_number)} · {String(selectedMapOrder.customer_name || '')}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMapOrder(null)}
                    aria-label="Close delivery map"
                    className="p-1.5 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <AdminDeliveryMapCard
                  latitude={Number.isFinite(lat) ? lat : null}
                  longitude={Number.isFinite(lng) ? lng : null}
                  accuracyM={
                    selectedMapOrder.deliveryLocationAccuracyM != null
                      ? Number(selectedMapOrder.deliveryLocationAccuracyM)
                      : null
                  }
                  capturedAt={
                    selectedMapOrder.deliveryLocationCapturedAt
                      ? String(selectedMapOrder.deliveryLocationCapturedAt)
                      : null
                  }
                  writtenAddressLines={lines}
                  customerName={String(selectedMapOrder.customer_name || '')}
                />
              </div>
            </div>
          );
        })()}
      </div>
    );
  }

  if (section === 'measurements') {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">Customer Measurements</h2>
        {measurements.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No custom-stitching measurement records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-4">Order</th>
                <th className="py-2 pr-4">Customer</th>
                <th className="py-2 pr-4">Design & Colour</th>
                <th className="py-2 pr-4">Mode / Spec</th>
                <th className="py-2">Review Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {measurements.map((m) => (
                <tr key={String(m.id)}>
                  <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(m.order_number)}</td>
                  <td className="py-3 pr-4">{String(m.customer_name)}</td>
                  <td className="py-3 pr-4">
                    {String(m.product_name)} ({String(m.color_name)})
                  </td>
                  <td className="py-3 pr-4 font-mono-tabular">
                    {m.size_mode === 'standard'
                      ? `Standard ${String(m.standard_size)}`
                      : `Chest ${String(m.chest || '—')} · Waist ${String(m.waist || '—')} · Shoulder ${String(m.shoulder || '—')} · Length ${String(m.dress_length || '—')}`}
                  </td>
                  <td className="py-3">
                    <select
                      value={String(m.status)}
                      onChange={async (e) => {
                        await apiRequest(`/api/admin/measurements/${m.id}/status`, {
                          method: 'PUT',
                          token: adminToken,
                          body: { status: e.target.value },
                        });
                        loadSectionData();
                      }}
                      className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      {['pending', 'submitted', 'reviewed', 'approved'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (section === 'customizations') {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">Custom-Stitching Requests</h2>
        {customizations.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No custom-stitching requests logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-4">Order</th>
                <th className="py-2 pr-4">Design</th>
                <th className="py-2 pr-4">Neck / Sleeve / Length</th>
                <th className="py-2 pr-4">Special Notes</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {customizations.map((c) => (
                <tr key={String(c.id)}>
                  <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(c.order_number)}</td>
                  <td className="py-3 pr-4">{String(c.product_name)}</td>
                  <td className="py-3 pr-4">
                    {[c.neck_change, c.sleeve_change, c.length_change].filter(Boolean).join(' · ') || 'Standard pattern'}
                  </td>
                  <td className="py-3 pr-4 text-[#6B6862]">{String(c.special_instructions || '—')}</td>
                  <td className="py-3">
                    <select
                      value={String(c.status)}
                      onChange={async (e) => {
                        await apiRequest(`/api/admin/customizations/${c.id}`, {
                          method: 'PUT',
                          token: adminToken,
                          body: { status: e.target.value },
                        });
                        loadSectionData();
                      }}
                      className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      {['requested', 'under_review', 'approved', 'in_stitching', 'completed'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (section === 'whatsapp') {
    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs flex flex-wrap items-center justify-between gap-4">
          <div>
            <strong>WhatsApp Business Cloud API Status:</strong>{' '}
            <span className={waConfigured ? 'text-[#16A34A]' : 'text-[#D97706]'}>
              {waConfigured
                ? 'Configured & Active'
                : 'Credentials Not Configured (Manual WhatsApp Dispatch Ready)'}
            </span>
          </div>
          {!waConfigured && (
            <span className="text-[#6B6862]">
              Set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN in server environment to automate dispatch.
            </span>
          )}
        </div>

        <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
          <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">WhatsApp Measurement Dispatches</h2>
          {notifications.length === 0 ? (
            <p className="text-xs text-[#6B6862]">No WhatsApp notifications logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                  <th className="py-2 pr-4">Order</th>
                  <th className="py-2 pr-4">Recipient</th>
                  <th className="py-2 pr-4">API Status</th>
                  <th className="py-2 pr-4">Details</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
                {notifications.map((n) => (
                  <tr key={String(n.id)}>
                    <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(n.order_number)}</td>
                    <td className="py-3 pr-4 font-mono-tabular">{String(n.recipient_phone)}</td>
                    <td className="py-3 pr-4">{String(n.api_status)}</td>
                    <td className="py-3 pr-4 text-[#6B6862] max-w-xs truncate">{String(n.error_detail || 'Delivered')}</td>
                    <td className="py-3 text-right space-x-2">
                      <a
                        href={String(n.manualWhatsAppUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E8E4DC] rounded"
                      >
                        <span>Send Manually</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/notifications/resend/${n.order_id}`, {
                            method: 'POST',
                            token: adminToken,
                          });
                          loadSectionData();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Retry API</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'payments' || section === 'advance_payments') {
    const list =
      section === 'advance_payments'
        ? payments.filter((p) => p.payment_stage === 'advance')
        : payments;
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">
          {section === 'advance_payments' ? 'Legacy Advance Records' : 'Cash on Delivery (COD) Payment Ledger'}
        </h2>
        {list.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No payment transactions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-4">Order</th>
                <th className="py-2 pr-4">Customer</th>
                <th className="py-2 pr-4">Payment Method</th>
                <th className="py-2 pr-4">Stage</th>
                <th className="py-2 pr-4">Amount</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {list.map((p) => (
                <tr key={String(p.id)}>
                  <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(p.order_number)}</td>
                  <td className="py-3 pr-4">{String(p.customer_name)}</td>
                  <td className="py-3 pr-4">
                    {String(p.method || 'cod').toLowerCase() === 'cod'
                      ? 'Cash on Delivery (COD)'
                      : `${String(p.gateway)} · ${String(p.method).toUpperCase()}`}
                  </td>
                  <td className="py-3 pr-4">{String(p.payment_stage)}</td>
                  <td className="py-3 pr-4 font-mono-tabular font-semibold">{formatINR(Number(p.amount))}</td>
                  <td className="py-3 pr-4">{String(p.status)}</td>
                  <td className="py-3 text-[#6B6862]">{formatDate(String(p.created_at))}</td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  if (section === 'refunds') {
    return (
      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h2 className="font-display text-xl sm:text-2xl font-semibold mb-4">Refund Requests & History</h2>
        {refunds.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No refund requests found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-4">Order</th>
                <th className="py-2 pr-4">Customer</th>
                <th className="py-2 pr-4">Amount</th>
                <th className="py-2 pr-4">Reason</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {refunds.map((r) => (
                <tr key={String(r.id)}>
                  <td className="py-3 pr-4 font-mono-tabular font-semibold">{String(r.order_number)}</td>
                  <td className="py-3 pr-4">{String(r.customer_name)}</td>
                  <td className="py-3 pr-4 font-mono-tabular">{formatINR(Number(r.amount))}</td>
                  <td className="py-3 pr-4 text-[#6B6862]">{String(r.reason)}</td>
                  <td className="py-3">
                    <select
                      value={String(r.status)}
                      onChange={async (e) => {
                        await apiRequest(`/api/admin/refunds/${r.id}`, {
                          method: 'PUT',
                          token: adminToken,
                          body: { status: e.target.value },
                        });
                        loadSectionData();
                      }}
                      className="px-2 py-1 rounded border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                    >
                      {['requested', 'processing', 'completed', 'rejected'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // Reports and Analytics
  const readyCount = products.filter((p) => p.productType === 'ready_to_ship').length;
  const customCount = products.filter((p) => p.productType === 'custom_stitching').length;
  const totalRev = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const totalCollected = orders.reduce((s, o) => s + Number(o.amount_paid || 0), 0);
  const totalPending = orders.reduce((s, o) => s + Number(o.remaining_balance || 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {[
          ['Catalog Split', `${readyCount} Ready / ${customCount} Custom`],
          ['Gross Order Volume', formatINR(totalRev)],
          ['Cash Collected', formatINR(totalCollected)],
          ['Outstanding Balances', formatINR(totalPending)],
        ].map(([label, val]) => (
          <div key={label} className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
            <p className="text-xs text-[#6B6862] mb-1">{label}</p>
            <p className="text-lg sm:text-xl font-semibold font-mono-tabular break-words">{val}</p>
          </div>
        ))}
      </div>

      <div className="p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
        <h3 className="font-display text-xl font-semibold mb-4">Product Unit Economics & Margin Ledger</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-xs font-mono-tabular">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-4 font-sans">Dress</th>
                <th className="py-2 pr-4">Internal Cost</th>
                <th className="py-2 pr-4">Selling Price</th>
                <th className="py-2 pr-4">Unit Margin</th>
                <th className="py-2">Variants</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-4 font-sans font-medium">{p.name}</td>
                  <td className="py-2.5 pr-4">{formatINR(p.adminPricing?.internalTotalCost || 0)}</td>
                  <td className="py-2.5 pr-4">{formatINR(p.adminPricing?.sellingPrice || 0)}</td>
                  <td className="py-2.5 pr-4 text-[#16A34A]">{formatINR(p.adminPricing?.estimatedMargin || 0)}</td>
                  <td className="py-2.5">{p.variants.length} shades</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

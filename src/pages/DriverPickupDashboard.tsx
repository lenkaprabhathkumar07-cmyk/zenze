import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  IndianRupee,
  Lock,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Package,
  PackageCheck,
  Phone,
  RefreshCw,
  RotateCcw,
  Sun,
  Truck,
  Upload,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { SmartImage } from '../components/SmartImage';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { formatDate, formatINR } from '../lib/format';
import type {
  DriverPickupDashboardData,
  DriverPickupTask,
  ParcelRecord,
  ParcelStatus,
  UserProfile,
} from '../shared/types';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected photo.'));
    reader.readAsDataURL(file);
  });
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentTimeString(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatAddressLines(addr: Record<string, unknown> | null | undefined): string {
  if (!addr) return 'Address not specified';
  return (
    [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode]
      .filter(Boolean)
      .map(String)
      .join(', ') || 'Address not specified'
  );
}

function getParcelBadgeClass(status: ParcelStatus): string {
  if (status === 'Delivered') {
    return 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]';
  }
  if (status === 'Delivery Failed' || status === 'Returned') {
    return 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#451A1A] dark:text-[#FCA5A5]';
  }
  if (status === 'Out for Delivery' || status === 'Dispatched') {
    return 'bg-[#DBEAFE] text-[#1E40AF] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD]';
  }
  return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03]/60 dark:text-[#FCD34D]';
}

type DriverTab = 'deliveries' | 'pickups' | 'history' | 'earnings';

const VALID_DRIVER_TABS: DriverTab[] = ['deliveries', 'pickups', 'history', 'earnings'];

export function DriverPickupDashboard() {
  const { driverUser, driverToken, setDriverAuth, theme, toggleTheme, route, navigate, goBack, showToast } = useStore();

  // Standalone login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Dashboard state synced with /driver/<tab> for Browser Back/Forward support
  const driverPathPart = (route || '/driver').split('?')[0].replace(/\/+$/, '');
  const driverSubSlug = driverPathPart.startsWith('/driver/') ? driverPathPart.slice('/driver/'.length) : '';
  const activeTab: DriverTab = VALID_DRIVER_TABS.includes(driverSubSlug as DriverTab)
    ? (driverSubSlug as DriverTab)
    : 'deliveries';
  const setActiveTab = useCallback(
    (nextTab: DriverTab) => {
      navigate(nextTab === 'deliveries' ? '/driver' : `/driver/${nextTab}`);
    },
    [navigate]
  );
  const [dashboard, setDashboard] = useState<DriverPickupDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyParcelId, setBusyParcelId] = useState<number | null>(null);
  const [busyReturnId, setBusyReturnId] = useState<number | null>(null);

  // Failure reason modal/inline state for parcel delivery failure
  const [failingParcel, setFailingParcel] = useState<ParcelRecord | null>(null);
  const [failureNote, setFailureNote] = useState('');

  // Collection confirmation modal state for reverse pickups
  const [collectingTask, setCollectingTask] = useState<DriverPickupTask | null>(null);
  const [collectedDate, setCollectedDate] = useState(getTodayDateString());
  const [collectedTime, setCollectedTime] = useState(getCurrentTimeString());
  const [confirmationPhotoUrl, setConfirmationPhotoUrl] = useState('');
  const [collectionNotes, setCollectionNotes] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!driverToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiRequest<DriverPickupDashboardData>('/api/driver/pickups', {
        token: driverToken,
      });
      setDashboard(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load driver assignments.');
    } finally {
      setLoading(false);
    }
  }, [driverToken]);

  useEffect(() => {
    if (driverToken) {
      loadDashboard();
    } else {
      setDashboard(null);
    }
  }, [driverToken, loadDashboard]);

  const handleDriverLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/driver/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password },
      });
      setDriverAuth(res.user, res.token);
      setPassword('');
      showToast(`Signed in to Driver Portal (${res.user.staffCode || res.user.name}).`);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Invalid driver credentials.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = () => {
    setDriverAuth(null, null);
    setDashboard(null);
    showToast('Signed out from Driver Portal.');
  };

  const handleParcelStatus = async (
    parcel: ParcelRecord,
    status: 'Out for Delivery' | 'Delivered' | 'Delivery Failed',
    note?: string
  ) => {
    if (!driverToken) return;
    setBusyParcelId(parcel.id);
    try {
      const res = await apiRequest<{ updated: boolean; dashboard: DriverPickupDashboardData }>(
        `/api/driver/deliveries/${parcel.id}/status`,
        {
          method: 'POST',
          token: driverToken,
          body: { status, note: note?.trim() || undefined },
        }
      );
      setDashboard(res.dashboard);
      setFailingParcel(null);
      setFailureNote('');
      showToast(`Parcel ${parcel.parcelCode} marked ${status}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update parcel status.');
    } finally {
      setBusyParcelId(null);
    }
  };

  const handleAcceptPickup = async (returnId: number) => {
    if (!driverToken) return;
    setBusyReturnId(returnId);
    try {
      const res = await apiRequest<{ accepted: boolean; dashboard: DriverPickupDashboardData }>(
        `/api/driver/pickups/${returnId}/accept`,
        { method: 'POST', token: driverToken, body: {} }
      );
      setDashboard(res.dashboard);
      showToast('Pickup assignment accepted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to accept pickup.');
    } finally {
      setBusyReturnId(null);
    }
  };

  const handleOnTheWayPickup = async (returnId: number) => {
    if (!driverToken) return;
    setBusyReturnId(returnId);
    try {
      const res = await apiRequest<{ updated: boolean; dashboard: DriverPickupDashboardData }>(
        `/api/driver/pickups/${returnId}/status`,
        {
          method: 'POST',
          token: driverToken,
          body: { status: 'on_the_way' },
        }
      );
      setDashboard(res.dashboard);
      showToast('Marked Driver On The Way.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update driver status.');
    } finally {
      setBusyReturnId(null);
    }
  };

  const openCollectionForm = (task: DriverPickupTask) => {
    setCollectingTask(task);
    setCollectedDate(getTodayDateString());
    setCollectedTime(getCurrentTimeString());
    setConfirmationPhotoUrl('');
    setCollectionNotes('');
    setFormError(null);
  };

  const handleUploadPhoto = async (file: File | undefined) => {
    if (!file || !collectingTask || !driverToken) return;
    setFormError(null);
    setUploadingPhoto(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiRequest<{ url: string }>(
        `/api/driver/pickups/${collectingTask.returnRequestId}/upload-photo`,
        {
          method: 'POST',
          token: driverToken,
          body: { dataUrl, fileName: file.name },
        }
      );
      setConfirmationPhotoUrl(res.url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleConfirmCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingTask || !driverToken) return;
    setFormError(null);

    if (!collectedDate || !collectedTime) {
      setFormError('Collected date and time are required.');
      return;
    }
    if (!confirmationPhotoUrl) {
      setFormError('Please upload a pickup confirmation photo before confirming Dress Collected.');
      return;
    }

    setBusyReturnId(collectingTask.returnRequestId);
    try {
      const res = await apiRequest<{ confirmed: boolean; dashboard: DriverPickupDashboardData }>(
        `/api/driver/pickups/${collectingTask.returnRequestId}/confirm-collection`,
        {
          method: 'POST',
          token: driverToken,
          body: {
            collectedDate,
            collectedTime,
            confirmationPhotoUrl,
            notes: collectionNotes.trim(),
          },
        }
      );
      setDashboard(res.dashboard);
      setCollectingTask(null);
      showToast('Dress collection confirmed! 12-hour refund timer started.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to confirm collection.');
    } finally {
      setBusyReturnId(null);
    }
  };

  const activeDeliveries = useMemo(
    () =>
      (dashboard?.deliveries || []).filter(
        (d) => d.parcelStatus !== 'Delivered' && d.parcelStatus !== 'Returned'
      ),
    [dashboard]
  );

  const completedDeliveries = useMemo(
    () =>
      (dashboard?.deliveries || []).filter(
        (d) => d.parcelStatus === 'Delivered' || d.parcelStatus === 'Returned'
      ),
    [dashboard]
  );

  const activePickups = useMemo(
    () => (dashboard?.tasks || []).filter((t) => !t.pickup.pickupConfirmedAt),
    [dashboard]
  );

  const completedPickups = useMemo(
    () => (dashboard?.tasks || []).filter((t) => Boolean(t.pickup.pickupConfirmedAt)),
    [dashboard]
  );

  // ==================== DEDICATED DRIVER LOGIN ====================
  if (!driverUser || !driverToken) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] flex flex-col">
        <header className="h-14 px-3 sm:px-5 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#141418] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 max-w-full overflow-hidden">
            <BrandLogo variant="simplified" className="min-w-0" imgClassName="h-6 max-w-full" showTagline taglineClassName="mt-0.5 text-[7px] font-semibold tracking-[0.16em]" />
            <span className="hidden min-[360px]:inline-block text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#EFECE6] dark:bg-[#222228] text-[#57544F] dark:text-[#B5B0A8] shrink-0">
              Driver Portal
            </span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer shrink-0"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <form
            onSubmit={handleDriverLogin}
            className="w-full max-w-md rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-7 shadow-sm space-y-5"
          >
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E] flex items-center justify-center">
                <Truck className="w-6 h-6" />
              </div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                ZENZE Fleet &amp; Reverse Logistics
              </div>
              <h1 className="font-display text-2xl font-semibold">Delivery Driver Sign In</h1>
              <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
                Enter your assigned Driver ID (<span className="font-mono-tabular">ZKS-XXXX</span>) or registered email and password.
              </p>
            </div>

            {loginError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] dark:bg-[#451A1A] text-[#991B1B] dark:text-[#FCA5A5] text-xs">
                {loginError}
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Driver Staff ID or Email</label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="ZKS-0001 or driver@zenze.fashion"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Password</label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-[#8E8980] absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter driver password"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-50"
            >
              {loginBusy ? 'Signing In...' : 'Sign In to Driver Portal'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  const stats = dashboard?.monthlyStats;

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-[#0E0E10] text-[#141413] dark:text-[#F5F3EE] flex flex-col">
      {/* Standalone Driver Topbar */}
      <header className="sticky top-0 z-30 h-16 px-3 sm:px-6 border-b border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF]/95 dark:bg-[#141418]/95 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {activeTab !== 'deliveries' && (
            <button
              type="button"
              onClick={() => goBack('/driver')}
              aria-label="Back to previous driver tab"
              className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#1B1B20] text-[#141413] dark:text-[#F5F3EE] hover:bg-[#141413] hover:text-white dark:hover:bg-[#F5F3EE] dark:hover:text-[#141413] text-xs font-medium shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Back</span>
            </button>
          )}
          <div className="w-9 h-9 rounded-xl bg-[#8C1D2F] text-white flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BrandLogo variant="simplified" imgClassName="h-5" />
              <span className="hidden min-[380px]:inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#8C1D2F]/10 text-[#8C1D2F] dark:text-[#E06D7E]">
                Driver Console
              </span>
            </div>
            <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] truncate">
              {dashboard?.staff.fullName || driverUser.name} ·{' '}
              <span className="font-mono-tabular font-semibold">
                {dashboard?.staff.staffCode || driverUser.staffCode}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            aria-label="Refresh driver assignments"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#1E1E24] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[#E8E4DC] dark:border-[#27272C] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] px-2.5 sm:px-3 py-2 text-xs font-medium text-[#DC2626] border border-[#DC2626]/30 rounded-lg hover:bg-[#DC2626]/10 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl 2xl:max-w-6xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-6">
        {loadError && (
          <div className="p-4 rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2]/70 dark:bg-[#451A1A] text-xs text-[#991B1B] dark:text-[#FCA5A5]">
            {loadError}
          </div>
        )}

        {/* Monthly Snapshot Strip */}
        {stats && (
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <div className="text-[11px] text-[#6B6862]">Active Parcel Deliveries</div>
              <div className="font-mono-tabular text-2xl font-bold mt-1 text-[#1E40AF] dark:text-[#93C5FD]">
                {activeDeliveries.length}
              </div>
              <div className="text-[11px] text-[#6B6862] mt-0.5">
                {stats.deliveredParcels} delivered this month
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <div className="text-[11px] text-[#6B6862]">Pending Return Pickups</div>
              <div className="font-mono-tabular text-2xl font-bold mt-1 text-[#D97706]">
                {activePickups.length}
              </div>
              <div className="text-[11px] text-[#6B6862] mt-0.5">
                {stats.completedPickups} collected this month
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]">
              <div className="text-[11px] text-[#6B6862]">Delivery + Pickup Earnings</div>
              <div className="font-mono-tabular text-2xl font-bold mt-1 text-[#15803D]">
                {formatINR(stats.deliveryEarnings + stats.totalPickupEarnings)}
              </div>
              <div className="text-[11px] text-[#6B6862] mt-0.5 font-mono-tabular">
                {formatINR(stats.deliveryEarnings)} del + {formatINR(stats.totalPickupEarnings)} pkp
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[#8C1D2F]/30 bg-[#8C1D2F]/6 dark:bg-[#8C1D2F]/15">
              <div className="text-[11px] font-medium text-[#8C1D2F] dark:text-[#E06D7E] flex items-center gap-1">
                <IndianRupee className="w-3 h-3" />
                <span>Net Monthly Payable</span>
              </div>
              <div className="font-mono-tabular text-2xl font-bold mt-1 text-[#8C1D2F] dark:text-[#E06D7E]">
                {formatINR(stats.finalMonthlyPayable)}
              </div>
              <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] mt-0.5 font-mono-tabular">
                Remaining: {formatINR(stats.remainingSalary)}
              </div>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
          {(
            [
              { id: 'deliveries', label: `Parcel Deliveries (${activeDeliveries.length})`, icon: Package },
              { id: 'pickups', label: `Return Pickups (${activePickups.length})`, icon: RotateCcw },
              {
                id: 'history',
                label: `Completed History (${completedDeliveries.length + completedPickups.length})`,
                icon: CheckCircle2,
              },
              { id: 'earnings', label: 'Monthly Earnings', icon: IndianRupee },
            ] as Array<{ id: DriverTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413]'
                    : 'bg-[#FFFFFF] dark:bg-[#16161A] border border-[#E8E4DC] dark:border-[#27272C] text-[#57544F] dark:text-[#B5B0A8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: ASSIGNED PARCEL DELIVERIES */}
        {activeTab === 'deliveries' && dashboard && (
          <div className="space-y-4">
            {activeDeliveries.length === 0 ? (
              <div className="p-10 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                No pending parcel deliveries are currently assigned to you.
              </div>
            ) : (
              activeDeliveries.map((parcel) => {
                const isBusy = busyParcelId === parcel.id;
                return (
                  <div
                    key={parcel.id}
                    className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E8E4DC] dark:border-[#27272C]">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-sm font-bold">{parcel.parcelCode}</span>
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getParcelBadgeClass(parcel.parcelStatus)}`}>
                            {parcel.parcelStatus}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B6862] mt-0.5">
                          Order <strong className="font-mono-tabular">{parcel.orderNumber}</strong> ·{' '}
                          {parcel.totalQuantity} item{parcel.totalQuantity === 1 ? '' : 's'} ·{' '}
                          <span className="font-mono-tabular">{formatINR(parcel.orderAmount)}</span>
                        </div>
                      </div>
                      {parcel.assignedAt && (
                        <div className="text-[11px] text-[#6B6862]">
                          Assigned {formatDate(parcel.assignedAt)}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862]">
                          Garment Summary
                        </div>
                        <div className="font-semibold text-sm">{parcel.productNames || parcel.itemsSummary}</div>
                        {parcel.itemsSummary && parcel.itemsSummary !== parcel.productNames && (
                          <div className="text-[#6B6862]">{parcel.itemsSummary}</div>
                        )}
                      </div>

                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#8C1D2F]" />
                          <span>{parcel.customerName}</span>
                        </div>
                        <a
                          href={`tel:${parcel.customerPhone}`}
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{parcel.customerPhone || 'No phone provided'}</span>
                        </a>
                        <div className="text-[11px] text-[#6B6862] leading-relaxed">
                          {formatAddressLines(parcel.deliveryAddress)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {parcel.parcelStatus !== 'Out for Delivery' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleParcelStatus(parcel, 'Out for Delivery')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Mark Out for Delivery</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleParcelStatus(parcel, 'Delivered')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Delivered</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setFailingParcel(parcel);
                          setFailureNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold border border-[#DC2626]/40 text-[#DC2626] rounded-lg hover:bg-[#DC2626]/10 cursor-pointer disabled:opacity-50"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Delivery Failed</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: ASSIGNED RETURN PICKUPS */}
        {activeTab === 'pickups' && dashboard && (
          <div className="space-y-4">
            {activePickups.length === 0 ? (
              <div className="p-10 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                No pending reverse pickups are currently assigned to you.
              </div>
            ) : (
              activePickups.map((task) => {
                const isAccepted = Boolean(task.pickup.acceptedAt);
                const isOnTheWay = task.pickup.pickupStatus === 'on_the_way';
                const isBusy = busyReturnId === task.returnRequestId;

                return (
                  <div
                    key={task.returnRequestId}
                    className="p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E8E4DC] dark:border-[#27272C] pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-sm font-bold">{task.returnNumber}</span>
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#DBEAFE] text-[#1E40AF]">
                            {task.returnStatus}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B6862] mt-0.5">
                          Order <strong className="font-mono-tabular">{task.orderNumber}</strong> ·{' '}
                          {task.pickupDeadlineAt
                            ? `2-Day Pickup Due: ${formatDate(task.pickupDeadlineAt)}`
                            : 'Active Reverse Pickup'}
                        </div>
                      </div>
                      {task.pickup.pickupDate && (
                        <div className="text-xs font-mono-tabular px-2.5 py-1 rounded bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C]">
                          {task.pickup.pickupDate}{' '}
                          {task.pickup.pickupSlot ? `(${task.pickup.pickupSlot})` : ''}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] flex gap-3">
                        <div className="w-14 h-18 rounded overflow-hidden shrink-0 bg-[#EFECE6]">
                          <SmartImage
                            src={task.productImage}
                            alt={task.productName}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="font-semibold truncate">{task.productName}</div>
                          <div className="text-[#6B6862]">
                            {task.colorName} · Size {task.sizeCode} · Qty {task.quantity}
                          </div>
                          <div className="text-[11px] text-[#8C1D2F] dark:text-[#E06D7E]">
                            Return reason: {task.reasonLabel}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#8C1D2F]" />
                          <span>{task.customerName}</span>
                        </div>
                        <a
                          href={`tel:${task.customerPhone}`}
                          className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E] hover:underline"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{task.customerPhone || 'No phone provided'}</span>
                        </a>
                        <div className="text-[11px] text-[#6B6862] leading-relaxed">
                          {formatAddressLines(task.deliveryAddress)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {!isAccepted && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAcceptPickup(task.returnRequestId)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          <span>Accept Pickup Assignment</span>
                        </button>
                      )}
                      {!isOnTheWay && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOnTheWayPickup(task.returnRequestId)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1E40AF] text-white rounded-lg cursor-pointer disabled:opacity-50"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Driver On The Way</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openCollectionForm(task)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#8C1D2F] hover:bg-[#731625] text-white rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Confirm Dress Collected (+ Photo)</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: COMPLETED HISTORY */}
        {activeTab === 'history' && dashboard && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
                Completed Parcel Deliveries ({completedDeliveries.length})
              </h2>
              {completedDeliveries.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                  No completed parcel deliveries recorded yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {completedDeliveries.map((p) => (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular font-bold">{p.parcelCode}</span>
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getParcelBadgeClass(p.parcelStatus)}`}>
                          {p.parcelStatus}
                        </span>
                      </div>
                      <div className="font-medium">
                        {p.customerName} · Order <span className="font-mono-tabular">{p.orderNumber}</span>
                      </div>
                      <div className="text-[#6B6862]">
                        {p.productNames} ({p.totalQuantity} qty)
                      </div>
                      {p.deliveredAt && (
                        <div className="text-[11px] text-[#15803D]">
                          Delivered on {formatDate(p.deliveredAt)}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#6B6862]">
                Completed Return Pickups ({completedPickups.length})
              </h2>
              {completedPickups.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] text-xs text-[#6B6862]">
                  No collected reverse pickups recorded yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {completedPickups.map((task) => (
                    <div
                      key={task.returnRequestId}
                      className="p-4 rounded-xl bg-[#DCFCE7]/50 dark:bg-[#14532D]/30 border border-[#16A34A]/30 flex flex-wrap items-center gap-3 text-xs"
                    >
                      {task.pickup.confirmationPhotoUrl && (
                        <div className="w-14 h-14 rounded-lg overflow-hidden border border-[#16A34A]/40 shrink-0">
                          <SmartImage
                            src={task.pickup.confirmationPhotoUrl}
                            alt="Confirmed pickup"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="space-y-0.5 flex-1 min-w-0">
                        <div className="font-semibold text-[#166534] dark:text-[#BBF7D0] flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {task.returnNumber} · {task.productName} ({task.customerName})
                          </span>
                        </div>
                        <div>
                          Collected on <strong>{task.pickup.collectedDate}</strong> at{' '}
                          <strong>{task.pickup.collectedTime}</strong> · Incentive:{' '}
                          <strong className="font-mono-tabular text-[#15803D]">
                            +{formatINR(task.pickup.pickupIncentiveAmount)}
                          </strong>
                        </div>
                        {task.refundDeadlineAt && (
                          <div className="text-[11px] text-[#6B6862] dark:text-[#A39F97] flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>12-hour customer refund SLA ends {formatDate(task.refundDeadlineAt)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: MONTHLY EARNINGS BREAKDOWN */}
        {activeTab === 'earnings' && dashboard && stats && (
          <div className="rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold">
                  Monthly Delivery &amp; Return Pickup Earnings
                </h2>
                <p className="text-xs text-[#6B6862]">
                  Month {String(stats.month).padStart(2, '0')}/{stats.year} · Payment Type:{' '}
                  <strong className="capitalize">
                    {dashboard.staff.paymentType.replace(/_/g, ' ')}
                  </strong>
                </p>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-[11px] text-[#6B6862]">Remaining Balance Payable</div>
                <div className="font-mono-tabular text-2xl font-bold text-[#8C1D2F] dark:text-[#E06D7E]">
                  {formatINR(stats.remainingSalary)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                <div className="text-[#6B6862]">Parcel Delivery Earnings</div>
                <div className="font-mono-tabular text-lg font-bold">{formatINR(stats.deliveryEarnings)}</div>
                <div className="text-[11px] text-[#6B6862]">
                  {stats.deliveredParcels} delivered parcel{stats.deliveredParcels === 1 ? '' : 's'}
                  {dashboard.staff.paymentType === 'per_parcel'
                    ? ` @ ${formatINR(stats.perParcelRate)}/parcel`
                    : ' (Fixed monthly salary)'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                <div className="text-[#6B6862]">Return Pickup Incentives</div>
                <div className="font-mono-tabular text-lg font-bold text-[#15803D]">
                  +{formatINR(stats.totalPickupEarnings)}
                </div>
                <div className="text-[11px] text-[#6B6862]">
                  {stats.completedPickups} confirmed collection{stats.completedPickups === 1 ? '' : 's'} @{' '}
                  {formatINR(stats.incentiveRate)}/pickup
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF9F7] dark:bg-[#0E0E10] border border-[#E8E4DC] dark:border-[#27272C] space-y-1">
                <div className="text-[#6B6862]">Bonuses / Deductions</div>
                <div className="font-mono-tabular text-lg font-bold">
                  +{formatINR(stats.totalBonuses)} / -{formatINR(stats.totalDeductions)}
                </div>
                <div className="text-[11px] text-[#6B6862]">
                  Paid so far: <strong className="font-mono-tabular">{formatINR(stats.totalPaid)}</strong>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Delivery Failed Reason Modal */}
      {failingParcel && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] overflow-y-auto flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleParcelStatus(failingParcel, 'Delivery Failed', failureNote);
            }}
            className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-4"
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#DC2626]">
                Report Delivery Failure
              </div>
              <h3 className="font-display text-xl font-semibold">
                {failingParcel.parcelCode} · {failingParcel.customerName}
              </h3>
            </div>
            <div className="text-xs">
              <label className="block font-medium mb-1">Failure Reason Note *</label>
              <textarea
                rows={3}
                required
                minLength={3}
                value={failureNote}
                onChange={(e) => setFailureNote(e.target.value)}
                placeholder="Customer unreachable after 2 call attempts, door locked..."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setFailingParcel(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyParcelId === failingParcel.id}
                className="px-4 py-2 text-xs font-semibold bg-[#DC2626] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busyParcelId === failingParcel.id ? 'Updating...' : 'Confirm Delivery Failed'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Return Pickup Collection Confirmation Modal */}
      {collectingTask && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] overflow-y-auto flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmCollection}
            className="my-auto w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] p-5 sm:p-6 space-y-4"
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8C1D2F] dark:text-[#E06D7E]">
                Confirm Reverse Pickup
              </div>
              <h3 className="font-display text-xl font-semibold">
                {collectingTask.returnNumber} · {collectingTask.productName}
              </h3>
              <p className="text-xs text-[#6B6862] mt-0.5">
                Confirming dress collection automatically starts the 12-hour customer refund SLA and credits your return pickup incentive.
              </p>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-[#FEE2E2] text-[#991B1B] text-xs">{formError}</div>
            )}

            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Collected Date *</label>
                <input
                  type="date"
                  required
                  value={collectedDate}
                  onChange={(e) => setCollectedDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Collected Time *</label>
                <input
                  type="time"
                  required
                  value={collectedTime}
                  onChange={(e) => setCollectedTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
                />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-medium">
                Pickup Confirmation Photo * (Mandatory proof of dress handover)
              </label>
              <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-[#8C1D2F] text-[#8C1D2F] dark:text-[#E06D7E] rounded-xl cursor-pointer hover:bg-[#8C1D2F]/5">
                <Upload className="w-4 h-4" />
                <span>
                  {uploadingPhoto
                    ? 'Uploading confirmation photo...'
                    : confirmationPhotoUrl
                      ? 'Replace Confirmation Photo'
                      : 'Take / Upload Pickup Photo'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    handleUploadPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {confirmationPhotoUrl && (
                <div className="w-24 h-24 rounded-lg overflow-hidden border border-[#16A34A]">
                  <SmartImage
                    src={confirmationPhotoUrl}
                    alt="Pickup confirmation preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="text-xs">
              <label className="block font-medium mb-1">Pickup Notes (Optional)</label>
              <input
                type="text"
                value={collectionNotes}
                onChange={(e) => setCollectionNotes(e.target.value)}
                placeholder="Parcel sealed with tags intact..."
                className="w-full px-3 py-2 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8E4DC] dark:border-[#27272C]">
              <button
                type="button"
                onClick={() => setCollectingTask(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingPhoto || busyReturnId === collectingTask.returnRequestId}
                className="px-5 py-2 text-xs font-semibold bg-[#15803D] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busyReturnId === collectingTask.returnRequestId
                  ? 'Confirming...'
                  : 'Confirm Dress Collected'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

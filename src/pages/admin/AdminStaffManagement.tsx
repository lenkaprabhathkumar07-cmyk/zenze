import React, { useCallback, useEffect, useState } from 'react';
import { Check, Edit3, KeyRound, Plus, Search, Shield, UserCheck, UserX, X } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { formatDate, formatINR } from '../../lib/format';
import type {
  PermissionKey,
  RolePermissionConfig,
  StaffJobRole,
  StaffMember,
  StaffPaymentType,
} from '../../shared/types';

export const JOB_ROLE_LABELS: Record<StaffJobRole, string> = {
  product_manager: 'Product Manager',
  stitching_manager: 'Stitching Manager',
  payment_manager: 'Payment Manager',
  parcel_manager: 'Parcel Manager',
  customer_support_manager: 'Customer Support Manager',
  delivery_person: 'Delivery Person (Driver)',
  tailor: 'Master Tailor',
  packer: 'Packer & Dispatch',
  manager: 'Store Manager',
  support: 'Support Associate',
  other: 'Other Staff',
};

interface PermissionMeta {
  key: PermissionKey;
  label: string;
  group: string;
  description: string;
  sensitive?: boolean;
}

export function AdminStaffManagement({ adminToken }: { adminToken: string }) {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<RolePermissionConfig[]>([]);
  const [permMeta, setPermMeta] = useState<PermissionMeta[]>([]);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [jobRole, setJobRole] = useState<StaffJobRole>('product_manager');
  const [paymentType, setPaymentType] = useState<StaffPaymentType>('fixed_monthly');
  const [perParcelAmount, setPerParcelAmount] = useState('45');
  const [monthlySalary, setMonthlySalary] = useState('18000');
  const [returnPickupIncentive, setReturnPickupIncentive] = useState('50');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modals: Reset Password + Custom Permissions Override
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [resetting, setResetting] = useState(false);

  const [permTarget, setPermTarget] = useState<StaffMember | null>(null);
  const [permUseRoleDefault, setPermUseRoleDefault] = useState(true);
  const [permSelected, setPermSelected] = useState<PermissionKey[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (roleFilter) params.set('role', roleFilter);
      const [staffRes, roleRes] = await Promise.all([
        apiRequest<{ staff: StaffMember[] }>(
          `/api/admin/staff${params.toString() ? `?${params.toString()}` : ''}`,
          { token: adminToken }
        ),
        apiRequest<{
          roles: RolePermissionConfig[];
          permissionMetadata: PermissionMeta[];
        }>('/api/admin/role-permissions', { token: adminToken }),
      ]);
      setStaff(Array.isArray(staffRes.staff) ? staffRes.staff : []);
      setRoleConfigs(Array.isArray(roleRes.roles) ? roleRes.roles : []);
      const rawMeta = roleRes.permissionMetadata as unknown;
      const normalizedMeta: PermissionMeta[] = Array.isArray(rawMeta)
        ? (rawMeta as PermissionMeta[])
        : rawMeta && typeof rawMeta === 'object'
          ? Object.entries(rawMeta as Record<string, { label?: string; group?: string; description?: string; sensitive?: boolean }>).map(
              ([key, val]) => ({
                key: key as PermissionKey,
                label: val?.label || key,
                group: val?.group || 'General',
                description: val?.description || '',
                sensitive: Boolean(val?.sensitive),
              })
            )
          : [];
      setPermMeta(normalizedMeta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, query, roleFilter]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleRoleChange = (nextRole: StaffJobRole) => {
    setJobRole(nextRole);
    if (!editingId) {
      setPaymentType(nextRole === 'delivery_person' ? 'per_parcel' : 'fixed_monthly');
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setAddress('');
    setJoiningDate(new Date().toISOString().slice(0, 10));
    setJobRole('product_manager');
    setPaymentType('fixed_monthly');
    setPerParcelAmount('45');
    setMonthlySalary('18000');
    setReturnPickupIncentive('50');
    setIsActive(true);
  };

  const startEdit = (member: StaffMember) => {
    setEditingId(member.id);
    setFullName(member.fullName);
    setPhone(member.phone);
    setEmail(member.email || '');
    setPassword('');
    setAddress(member.address);
    setJoiningDate(member.joiningDate || new Date().toISOString().slice(0, 10));
    setJobRole(member.jobRole);
    setPaymentType(member.paymentType);
    setPerParcelAmount(String(member.perParcelAmount));
    setMonthlySalary(String(member.monthlySalary));
    setReturnPickupIncentive(String(member.returnPickupIncentive ?? 50));
    setIsActive(member.isActive);
    setMessage(null);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const body: Record<string, unknown> = {
        fullName,
        phone,
        email: email.trim() || undefined,
        address,
        joiningDate,
        jobRole,
        paymentType,
        perParcelAmount: paymentType === 'per_parcel' ? Number(perParcelAmount) || 0 : 0,
        monthlySalary: paymentType === 'fixed_monthly' ? Number(monthlySalary) || 0 : 0,
        returnPickupIncentive: Math.max(0, Number(returnPickupIncentive) || 0),
        isActive,
      };
      if (!editingId && password.trim()) {
        body.password = password;
      }
      if (editingId) {
        const res = await apiRequest<{ staff: StaffMember }>(`/api/admin/staff/${editingId}`, {
          method: 'PUT',
          token: adminToken,
          body,
        });
        setMessage(`Updated ${res.staff.fullName} (${res.staff.staffCode}).`);
      } else {
        const res = await apiRequest<{ staff: StaffMember }>('/api/admin/staff', {
          method: 'POST',
          token: adminToken,
          body,
        });
        setMessage(
          `Created ${res.staff.fullName} with ID ${res.staff.staffCode}${
            res.staff.email ? ` · Login ready via ${res.staff.staffCode} or ${res.staff.email}` : ''
          }.`
        );
      }
      resetForm();
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/staff/${member.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { isActive: !member.isActive },
      });
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update employee status.');
    }
  };

  const openResetModal = (member: StaffMember) => {
    setResetTarget(member);
    setResetEmail(member.email || '');
    setResetNewPassword('');
    setError(null);
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    setError(null);
    try {
      const res = await apiRequest<{ staff: StaffMember; message: string }>(
        `/api/admin/staff/${resetTarget.id}/reset-password`,
        {
          method: 'POST',
          token: adminToken,
          body: {
            newPassword: resetNewPassword,
            email: resetEmail.trim() || undefined,
          },
        }
      );
      setMessage(res.message);
      setResetTarget(null);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset credentials.');
    } finally {
      setResetting(false);
    }
  };

  const openPermissionsModal = (member: StaffMember) => {
    const roleCfg = roleConfigs.find((r) => r.roleKey === member.jobRole);
    const hasOverride = Array.isArray(member.customPermissions);
    setPermTarget(member);
    setPermUseRoleDefault(!hasOverride);
    setPermSelected(hasOverride ? member.customPermissions! : roleCfg?.permissions || []);
  };

  const handleSaveCustomPermissions = async () => {
    if (!permTarget) return;
    setSavingPerms(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/staff/${permTarget.id}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          customPermissions: permUseRoleDefault ? null : permSelected,
        },
      });
      setMessage(
        `Saved ${permUseRoleDefault ? 'role-default' : 'custom'} permissions for ${permTarget.fullName} (${permTarget.staffCode}).`
      );
      setPermTarget(null);
      await loadStaff();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update permissions.');
    } finally {
      setSavingPerms(false);
    }
  };

  const togglePermKey = (key: PermissionKey) => {
    setPermUseRoleDefault(false);
    setPermSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const groupedPerms = (Array.isArray(permMeta) ? permMeta : []).reduce<Record<string, PermissionMeta[]>>(
    (acc, item) => {
      if (!acc[item.group]) acc[item.group] = [];
      acc[item.group].push(item);
      return acc;
    },
    {}
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Employee & Role Credential Management</h2>
          <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
            Add managers, drivers, and tailors, issue Staff IDs (ZKS-XXXX) with portal login credentials, reset passwords, and fine-tune permissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#6B6862] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Name, Email, ZKS-ID..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full min-[400px]:w-auto px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A]"
          >
            <option value="">All Roles</option>
            {Object.entries(JOB_ROLE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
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

      {/* Add / Edit Employee Form */}
      <form
        onSubmit={handleSubmit}
        className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">
            {editingId ? 'Edit Employee Profile & Credentials' : 'Create New Employee Account'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-[#8C1D2F] underline cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Ananya Sharma"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1">Phone Number</label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98XXXXXXXX"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1">Assigned Role</label>
            <select
              value={jobRole}
              onChange={(e) => handleRoleChange(e.target.value as StaffJobRole)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              {Object.entries(JOB_ROLE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1">Joining Date</label>
            <input
              type="date"
              value={joiningDate}
              onChange={(e) => setJoiningDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium mb-1">
              Login Email {jobRole === 'delivery_person' ? '(/driver Portal)' : '(/staff Portal)'}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="employee@zenze.fashion"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          {!editingId ? (
            <div>
              <label className="block text-[11px] font-medium mb-1">Initial Portal Password (Min 8 chars)</label>
              <input
                type="password"
                minLength={password ? 8 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Set password for portal sign in"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
          ) : (
            <div className="flex items-end">
              <p className="text-[11px] text-[#6B6862] pb-2">
                Use &ldquo;Reset Password&rdquo; on the employee row to change password.
              </p>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium mb-1">Payment Type</label>
            <select
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as StaffPaymentType)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            >
              <option value="fixed_monthly">Fixed Monthly Salary</option>
              <option value="per_parcel">Per Parcel Delivery</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1">
              {paymentType === 'per_parcel' ? 'Payment Per Parcel (₹)' : 'Monthly Salary (₹)'}
            </label>
            <input
              type="number"
              min={0}
              required
              value={paymentType === 'per_parcel' ? perParcelAmount : monthlySalary}
              onChange={(e) =>
                paymentType === 'per_parcel'
                  ? setPerParcelAmount(e.target.value)
                  : setMonthlySalary(e.target.value)
              }
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-[11px] font-medium mb-1">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Area, city, pincode"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium mb-1">Return Pickup Incentive (₹ / pickup)</label>
            <input
              type="number"
              min={0}
              value={returnPickupIncentive}
              onChange={(e) => setReturnPickupIncentive(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="accent-[#8C1D2F]"
            />
            <span>Active Portal Account</span>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : editingId ? 'Update Employee' : 'Create Employee'}</span>
          </button>
        </div>
      </form>

      {/* Employees Table */}
      <div className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-x-auto">
        {loading ? (
          <p className="text-xs text-[#6B6862]">Loading employees...</p>
        ) : staff.length === 0 ? (
          <p className="text-xs text-[#6B6862]">No employee records match your filter.</p>
        ) : (
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E4DC] dark:border-[#27272C] text-[#6B6862]">
                <th className="py-2 pr-3">Staff ID</th>
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Portal Login</th>
                <th className="py-2 pr-3">Pay Model</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E4DC]/60 dark:divide-[#27272C]/60">
              {staff.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 pr-3 font-mono-tabular font-semibold text-[#8C1D2F] dark:text-[#E06D7E]">
                    {m.staffCode}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium">{m.fullName}</div>
                    <div className="text-[11px] text-[#6B6862]">{m.phone || 'No phone'}</div>
                  </td>
                  <td className="py-3 pr-3">
                    <div>{JOB_ROLE_LABELS[m.jobRole] || m.jobRole}</div>
                    {Array.isArray(m.customPermissions) && (
                      <div className="text-[10px] text-[#8C1D2F] dark:text-[#E06D7E]">
                        Custom override ({m.customPermissions.length} perms)
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="text-[11px]">{m.email || 'No login email set'}</div>
                    <div className="text-[10px] text-[#6B6862]">
                      {m.lastLoginAt ? `Last login: ${formatDate(m.lastLoginAt)}` : m.userId ? 'Never signed in' : 'No credentials'}
                    </div>
                  </td>
                  <td className="py-3 pr-3 font-mono-tabular">
                    <div>
                      {m.paymentType === 'per_parcel'
                        ? `${formatINR(m.perParcelAmount)} / parcel`
                        : `${formatINR(m.monthlySalary)} / mo`}
                    </div>
                    <div className="text-[10px] text-[#6B6862]">
                      Pickup: {formatINR(m.returnPickupIncentive ?? 50)}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(m)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                        m.isActive
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#14532D] dark:text-[#BBF7D0]'
                          : 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#27272C] dark:text-[#A39F97]'
                      }`}
                    >
                      {m.isActive ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                      <span>{m.isActive ? 'Active' : 'Inactive'}</span>
                    </button>
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => openPermissionsModal(m)}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                      title="Configure Custom Permissions"
                    >
                      <Shield className="w-3 h-3" />
                      <span>Permissions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openResetModal(m)}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                      title="Set or Reset Password"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>Password</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      className="inline-flex items-center gap-1 px-2 py-1 border border-[#E8E4DC] dark:border-[#27272C] rounded cursor-pointer hover:bg-[#FAF9F7] dark:hover:bg-[#1E1E24]"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Password Reset Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-3 sm:p-4">
          <form
            onSubmit={handleResetPasswordSubmit}
            className="my-auto w-full max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">
                Set / Reset Credentials · {resetTarget.staffCode}
              </h3>
              <button type="button" onClick={() => setResetTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6B6862]">
              Employee: <strong>{resetTarget.fullName}</strong> ({JOB_ROLE_LABELS[resetTarget.jobRole]})
            </p>
            <div>
              <label className="block text-[11px] font-medium mb-1">Portal Login Email</label>
              <input
                type="email"
                required={!resetTarget.email}
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="employee@zenze.fashion"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1">New Password (minimum 8 characters)</label>
              <input
                type="password"
                required
                minLength={8}
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                placeholder="Enter new strong password"
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-3 py-2 text-xs border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetting}
                className="px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {resetting ? 'Updating...' : 'Save Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Permission Override Modal */}
      {permTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 overflow-y-auto flex items-center justify-center p-3 sm:p-4">
          <div className="my-auto w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#E8E4DC] dark:border-[#27272C] flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-semibold">
                  Permissions Override · {permTarget.fullName} ({permTarget.staffCode})
                </h3>
                <p className="text-xs text-[#6B6862]">
                  Role: {JOB_ROLE_LABELS[permTarget.jobRole]}
                </p>
              </div>
              <button type="button" onClick={() => setPermTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <label className="flex items-center gap-2 p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={permUseRoleDefault}
                  onChange={(e) => {
                    const useDefault = e.target.checked;
                    setPermUseRoleDefault(useDefault);
                    if (useDefault) {
                      const rc = roleConfigs.find((r) => r.roleKey === permTarget.jobRole);
                      setPermSelected(rc?.permissions || []);
                    }
                  }}
                  className="accent-[#8C1D2F]"
                />
                <span>Inherit global permissions from assigned role configuration</span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.entries(groupedPerms).map(([groupName, items]) => (
                  <div
                    key={groupName}
                    className="p-3 rounded-lg border border-[#E8E4DC] dark:border-[#27272C] space-y-2"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862]">
                      {groupName}
                    </p>
                    {items.map((item) => {
                      const checked = permSelected.includes(item.key);
                      return (
                        <label key={item.key} className="flex items-start gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermKey(item.key)}
                            className="mt-0.5 accent-[#8C1D2F]"
                          />
                          <div>
                            <span className="font-medium">{item.label}</span>
                            {item.sensitive && (
                              <span className="ml-1.5 text-[10px] text-[#8C1D2F] font-semibold">(Admin Sensitive)</span>
                            )}
                            <p className="text-[10px] text-[#6B6862]">{item.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-[#E8E4DC] dark:border-[#27272C] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermTarget(null)}
                className="px-3 py-2 text-xs border border-[#E8E4DC] dark:border-[#27272C] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingPerms}
                onClick={handleSaveCustomPermissions}
                className="px-4 py-2 text-xs font-medium bg-[#8C1D2F] text-white rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingPerms ? 'Saving...' : 'Save Employee Permissions'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

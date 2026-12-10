import React, { useCallback, useEffect, useState } from 'react';
import { Check, Shield } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import type { PermissionKey, RolePermissionConfig, StaffPortalRoleKey } from '../../shared/types';

interface PermissionMeta {
  key: PermissionKey;
  label: string;
  group: string;
  description: string;
  sensitive?: boolean;
}

export function AdminRolePermissions({ adminToken }: { adminToken: string }) {
  const [roles, setRoles] = useState<RolePermissionConfig[]>([]);
  const [metadata, setMetadata] = useState<PermissionMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRole, setSavingRole] = useState<StaffPortalRoleKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        roles: RolePermissionConfig[];
        permissionMetadata: PermissionMeta[];
      }>('/api/admin/role-permissions', { token: adminToken });
      setRoles(Array.isArray(res.roles) ? res.roles : []);
      const rawMeta = res.permissionMetadata as unknown;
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
      setMetadata(normalizedMeta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load role permissions.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    loadRoles();
  }, [loadRoles]);

  const togglePermission = (roleKey: StaffPortalRoleKey, permKey: PermissionKey) => {
    setRoles((prev) =>
      prev.map((r) => {
        if (r.roleKey !== roleKey) return r;
        const exists = r.permissions.includes(permKey);
        return {
          ...r,
          permissions: exists ? r.permissions.filter((p) => p !== permKey) : [...r.permissions, permKey],
        };
      })
    );
  };

  const toggleRoleActive = (roleKey: StaffPortalRoleKey) => {
    setRoles((prev) =>
      prev.map((r) => (r.roleKey === roleKey ? { ...r, isActive: !r.isActive } : r))
    );
  };

  const handleSaveRole = async (role: RolePermissionConfig) => {
    setSavingRole(role.roleKey);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ role: RolePermissionConfig }>(
        `/api/admin/role-permissions/${role.roleKey}`,
        {
          method: 'PUT',
          token: adminToken,
          body: {
            displayName: role.displayName,
            description: role.description,
            permissions: role.permissions,
            isActive: role.isActive,
          },
        }
      );
      setRoles((prev) => prev.map((r) => (r.roleKey === role.roleKey ? res.role : r)));
      setMessage(`Saved ${res.role.displayName} permission matrix (${res.role.permissions.length} active capabilities).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role permissions.');
    } finally {
      setSavingRole(null);
    }
  };

  const grouped = (Array.isArray(metadata) ? metadata : []).reduce<Record<string, PermissionMeta[]>>(
    (acc, item) => {
      if (!acc[item.group]) acc[item.group] = [];
      acc[item.group].push(item);
      return acc;
    },
    {}
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold">Staff Role Permissions Matrix</h2>
        <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">
          Configure exact capabilities for all 5 ZENZE staff roles. Sensitive owner privileges (such as Refund Authorization and Direct Product Publishing) remain disabled by default unless explicitly granted.
        </p>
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

      {loading ? (
        <p className="text-xs text-[#6B6862]">Loading configurable roles...</p>
      ) : (
        <div className="space-y-6">
          {roles.map((role) => (
            <section
              key={role.roleKey}
              className="p-4 sm:p-5 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-[#FFFFFF] dark:bg-[#16161A] space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
                <div className="space-y-1 max-w-2xl min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Shield className="w-4 h-4 text-[#8C1D2F] shrink-0" />
                    <h3 className="font-display text-lg font-semibold">{role.displayName}</h3>
                    <span className="font-mono-tabular text-[11px] text-[#6B6862]">({role.roleKey})</span>
                  </div>
                  <p className="text-xs text-[#6B6862] dark:text-[#A39F97]">{role.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={role.isActive}
                      onChange={() => toggleRoleActive(role.roleKey)}
                      className="accent-[#8C1D2F]"
                    />
                    <span>Role Enabled</span>
                  </label>
                  <button
                    type="button"
                    disabled={savingRole === role.roleKey}
                    onClick={() => handleSaveRole(role)}
                    className="px-4 py-2 text-xs font-medium bg-[#141413] text-white dark:bg-[#F5F3EE] dark:text-[#141413] hover:bg-[#8C1D2F] dark:hover:bg-[#C43E52] dark:hover:text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {savingRole === role.roleKey ? 'Saving...' : 'Save Permissions'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.entries(grouped).map(([groupName, items]) => (
                  <div
                    key={groupName}
                    className="p-3.5 rounded-lg border border-[#E8E4DC]/80 dark:border-[#27272C] bg-[#FAF9F7] dark:bg-[#0E0E10] space-y-2.5"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6862]">
                      {groupName}
                    </p>
                    {items.map((item) => {
                      const active = role.permissions.includes(item.key);
                      return (
                        <label key={item.key} className="flex items-start gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => togglePermission(role.roleKey, item.key)}
                            className="mt-0.5 accent-[#8C1D2F]"
                          />
                          <div>
                            <div className="font-medium">
                              {item.label}
                              {item.sensitive && (
                                <span className="ml-1 text-[10px] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
                                  · Owner Guarded
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-[#6B6862]">{item.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

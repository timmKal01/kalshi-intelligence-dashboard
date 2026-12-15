'use client';

import { useState } from 'react';
import { Shield } from 'lucide-react';
import { apiSend, useApi } from '@/lib/client/api';
import { fmtDateTime } from '@/lib/format';
import { Badge, Button, ErrorPanel, Panel, PanelHeader, Table, TD, TH, TR, TableSkeleton, useToast } from '@/components/ui/primitives';
import { PageHeader } from '@/components/common/data-mode';

interface AccountRow {
    id: string;
    email: string;
    name: string | null;
    plan: 'free' | 'pro';
    planSource: 'signup' | 'manual' | 'polar';
    currentPeriodEnd: string | null;
    role: 'owner' | 'member';
    disabled: boolean;
    createdAt: string;
    lastLoginAt: string | null;
}

interface UsersResponse {
    users: AccountRow[];
    count: number;
}

export default function AdminPage() {
    const { data, error, refresh } = useApi<UsersResponse>('/api/admin/users');
    const toast = useToast();
    const [busyId, setBusyId] = useState<string | null>(null);

    async function update(user: AccountRow, patch: { plan?: 'free' | 'pro'; disabled?: boolean }) {
        setBusyId(user.id);
        try {
            await apiSend<{ id: string }>('/api/admin/users', 'PATCH', { userId: user.id, ...patch });
            toast.push('Account updated.', 'ok');
            refresh();
        } catch (caught) {
            toast.push(caught instanceof Error ? caught.message : 'Update failed.', 'error');
        } finally {
            setBusyId(null);
        }
    }

    if (error && !data) {
        return (
            <Panel>
                <ErrorPanel message={error} onRetry={refresh} />
            </Panel>
        );
    }

    return (
        <div>
            <PageHeader
                title="Accounts"
                description="Owner only. Grant or remove Pro by hand, or disable an account. Password hashes and sessions are never shown here."
            />
            <Panel>
                <PanelHeader
                    title={`${data?.count ?? 0} account${(data?.count ?? 0) === 1 ? '' : 's'}`}
                    subtitle="Manual Pro grants never expire. Polar subscriptions end when their period or a revocation says so."
                    action={<Shield size={14} className="text-accent" />}
                />
                {!data ? (
                    <TableSkeleton rows={6} columns={7} />
                ) : data.users.length === 0 ? (
                    <p className="p-4 text-[12px] text-muted">No accounts yet.</p>
                ) : (
                    <Table>
                        <thead>
                            <tr>
                                <TH>Account</TH>
                                <TH>Plan</TH>
                                <TH>Role</TH>
                                <TH>Created</TH>
                                <TH>Last sign in</TH>
                                <TH>Status</TH>
                                <TH align="right">Actions</TH>
                            </tr>
                        </thead>
                        <tbody>
                            {data.users.map((user) => (
                                <TR key={user.id}>
                                    <TD>
                                        <div className="text-[12px] text-ink">{user.email}</div>
                                        {user.name ? <div className="text-[10.5px] text-dim">{user.name}</div> : null}
                                    </TD>
                                    <TD>
                                        <Badge tone={user.plan === 'pro' ? 'up' : 'outline'}>{user.plan === 'pro' ? 'Pro' : 'Free'}</Badge>
                                        <div className="mt-0.5 text-[10px] text-dim">
                                            {user.planSource}
                                            {user.currentPeriodEnd ? ` · until ${fmtDateTime(user.currentPeriodEnd)}` : ''}
                                        </div>
                                    </TD>
                                    <TD className="text-[11px] text-muted">{user.role}</TD>
                                    <TD className="text-[10.5px] text-dim">{fmtDateTime(user.createdAt)}</TD>
                                    <TD className="text-[10.5px] text-dim">{user.lastLoginAt ? fmtDateTime(user.lastLoginAt) : 'never'}</TD>
                                    <TD>
                                        <Badge tone={user.disabled ? 'down' : 'neutral'}>{user.disabled ? 'disabled' : 'active'}</Badge>
                                    </TD>
                                    <TD align="right">
                                        <div className="flex flex-wrap justify-end gap-1.5">
                                            {user.plan === 'pro' ? (
                                                <Button variant="secondary" size="sm" loading={busyId === user.id} onClick={() => update(user, { plan: 'free' })}>
                                                    Set Free
                                                </Button>
                                            ) : (
                                                <Button variant="primary" size="sm" loading={busyId === user.id} onClick={() => update(user, { plan: 'pro' })}>
                                                    Grant Pro
                                                </Button>
                                            )}
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                loading={busyId === user.id}
                                                onClick={() => update(user, { disabled: !user.disabled })}
                                            >
                                                {user.disabled ? 'Enable' : 'Disable'}
                                            </Button>
                                        </div>
                                    </TD>
                                </TR>
                            ))}
                        </tbody>
                    </Table>
                )}
            </Panel>
            <p className="mt-3 text-[11px] leading-relaxed text-dim">
                The first account created becomes the owner. Extra owners can be listed in the ADMIN_EMAILS environment variable (comma separated).
                Plan limits are enforced on the server in every route handler.
            </p>
        </div>
    );
}

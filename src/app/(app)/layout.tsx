import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { currentUser } from '@/lib/auth/guard';
import { planSummary } from '@/lib/auth/entitlement';
import { isAdmin } from '@/lib/auth/users';
import { Shell } from '@/components/layout/shell';

/**
 * Server layout for every signed in screen. Middleware already turns away
 * visitors with no session cookie; this checks the session against the store,
 * so a forged or expired cookie is sent to sign in before any data is fetched.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
    const user = await currentUser();
    if (!user) redirect('/sign-in');
    const plan = planSummary(user);
    return (
        <Shell
            user={{
                email: user.email,
                name: user.name,
                plan: plan.plan,
                planLabel: plan.label,
                source: plan.source,
                currentPeriodEnd: plan.currentPeriodEnd,
                admin: isAdmin(user),
            }}
        >
            {children}
        </Shell>
    );
}

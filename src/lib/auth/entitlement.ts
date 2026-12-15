import type { Plan, User } from '@/lib/auth/users';

/**
 * One place that decides what a plan may do. Routes ask for a feature, they do
 * not compare plan strings by hand, so a new limit cannot be missed somewhere.
 */

export interface PlanLimits {
    label: string;
    /** Rows the explorer may return. */
    markets: number;
    /** CSV export of a run dataset or the market table. */
    csv: boolean;
    /** On demand level ladder read from Kalshi for one market. */
    liveLevels: boolean;
    /** Saved monitor rules. */
    monitors: number;
    /** Starting a new Actor run, which spends real Apify credits. */
    runStart: boolean;
    /** Watchlists that may be saved. */
    watchlists: number;
}

export const PLANS: Record<Plan, PlanLimits> = {
    free: { label: 'Free', markets: 100, csv: false, liveLevels: false, monitors: 2, runStart: false, watchlists: 3 },
    pro: { label: 'Pro', markets: 5000, csv: true, liveLevels: true, monitors: 40, runStart: true, watchlists: 50 },
};

export type Feature = 'csv' | 'liveLevels' | 'runStart';

/** A paid plan stops applying when its period ends, until the webhook renews it. */
export function effectivePlan(user: Pick<User, 'plan' | 'disabled' | 'currentPeriodEnd'> | null): Plan {
    if (!user || user.disabled) return 'free';
    if (user.plan !== 'pro') return 'free';
    if (!user.currentPeriodEnd) return 'pro';
    const end = Date.parse(user.currentPeriodEnd);
    if (!Number.isFinite(end)) return 'pro';
    return end > Date.now() ? 'pro' : 'free';
}

export function limitsFor(user: Pick<User, 'plan' | 'disabled' | 'currentPeriodEnd'> | null): PlanLimits {
    return PLANS[effectivePlan(user)];
}

export function hasFeature(user: Pick<User, 'plan' | 'disabled' | 'currentPeriodEnd'> | null, feature: Feature): boolean {
    return limitsFor(user)[feature];
}

export interface PlanSummary {
    plan: Plan;
    label: string;
    source: 'signup' | 'manual' | 'polar' | null;
    currentPeriodEnd: string | null;
    limits: PlanLimits;
}

export function planSummary(user: User | null): PlanSummary {
    const plan = effectivePlan(user);
    return {
        plan,
        label: PLANS[plan].label,
        source: user?.planSource ?? null,
        currentPeriodEnd: user?.currentPeriodEnd ?? null,
        limits: PLANS[plan],
    };
}

import { hasActiveProSubscription, HOST_PLAN_TIER_IDS } from '../config/hostPlans';

export const HOST_ORGANIZER_BADGE_TITLES = Object.freeze({
    pro: 'Active Pro Organizer',
    host: 'Tournament Host'
});

/**
 * @param {object} [options]
 * @param {object} [options.entitlements]
 * @param {string} [options.hostPlanTier] — tournament-scoped plan stamp
 * @param {boolean} [options.isTournamentOrganizer] — name matches cup creator
 * @param {number} [options.now]
 * @returns {{ show: boolean, variant: 'pro' | 'host' | null, title: string }}
 */
export function resolveHostOrganizerBadge({
    entitlements = null,
    hostPlanTier = null,
    isTournamentOrganizer = false,
    now = Date.now()
} = {}) {
    if (hasActiveProSubscription(entitlements, now)) {
        return {
            show: true,
            variant: 'pro',
            title: HOST_ORGANIZER_BADGE_TITLES.pro
        };
    }

    if (isTournamentOrganizer && hostPlanTier === HOST_PLAN_TIER_IDS.PRO_49) {
        return {
            show: true,
            variant: 'pro',
            title: HOST_ORGANIZER_BADGE_TITLES.pro
        };
    }

    if (
        isTournamentOrganizer &&
        hostPlanTier &&
        Object.values(HOST_PLAN_TIER_IDS).includes(hostPlanTier)
    ) {
        return {
            show: true,
            variant: 'host',
            title: HOST_ORGANIZER_BADGE_TITLES.host
        };
    }

    return { show: false, variant: null, title: '' };
}
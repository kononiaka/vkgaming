import { resolveHostOrganizerBadge, HOST_ORGANIZER_BADGE_TITLES } from '../utils/hostOrganizerBadge';
import { HOST_PLAN_TIER_IDS } from '../config/hostPlans';

const NOW = 1_700_000_000_000;

describe('resolveHostOrganizerBadge', () => {
    test('shows pro badge for active subscription', () => {
        expect(
            resolveHostOrganizerBadge({
                entitlements: {
                    subscription: {
                        tier: HOST_PLAN_TIER_IDS.PRO_49,
                        status: 'active',
                        currentPeriodEnd: NOW + 60_000
                    }
                },
                now: NOW
            })
        ).toEqual({
            show: true,
            variant: 'pro',
            title: HOST_ORGANIZER_BADGE_TITLES.pro
        });
    });

    test('does not show permanent pro badge without subscription', () => {
        expect(
            resolveHostOrganizerBadge({
                entitlements: null,
                isTournamentOrganizer: false,
                now: NOW
            })
        ).toEqual({ show: false, variant: null, title: '' });
    });

    test('shows tournament host star for organizer on stamped cup', () => {
        expect(
            resolveHostOrganizerBadge({
                hostPlanTier: HOST_PLAN_TIER_IDS.STANDARD_10,
                isTournamentOrganizer: true,
                now: NOW
            })
        ).toEqual({
            show: true,
            variant: 'host',
            title: HOST_ORGANIZER_BADGE_TITLES.host
        });
    });

    test('shows pro styling when cup was hosted under pro plan tier', () => {
        expect(
            resolveHostOrganizerBadge({
                hostPlanTier: HOST_PLAN_TIER_IDS.PRO_49,
                isTournamentOrganizer: true,
                now: NOW
            })
        ).toEqual({
            show: true,
            variant: 'pro',
            title: HOST_ORGANIZER_BADGE_TITLES.pro
        });
    });
});

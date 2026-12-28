import {
    canCreateTournamentWithEntitlements,
    canSelectKickOffMaxPlayers,
    canSelectTournamentTypeBaseline,
    canAssignTournamentSeason,
    canUseSeasonCupPoints,
    getRequiredTierForTournamentConfig,
    hasActiveProSubscription,
    hasHostTierAccess,
    HOST_PLAN_TIER_IDS
} from '../config/hostPlans';

const NOW = 1_700_000_000_000;

describe('getRequiredTierForTournamentConfig', () => {
    test('free tier: 4-player kick-off single elim only, no pro options', () => {
        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 4,
                type: 'kick-off',
                loserBracket: false
            })
        ).toBe(HOST_PLAN_TIER_IDS.FREE);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 8,
                type: 'kick-off'
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);
    });

    test('standard_10: more than 4 free slots within 32 on allowed formats', () => {
        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 16,
                type: 'kick-off'
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 32,
                type: 'swiss'
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 12,
                type: 'league'
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);
    });

    test('all_access_20: pro features, >32 slots, or premium formats', () => {
        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 8,
                type: 'kick-off',
                matcherinoUrl: 'https://matcherino.com/t/event/abc'
            })
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 8,
                type: 'kick-off',
                requireHostConfirmation: true
            })
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 64,
                type: 'kick-off'
            })
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 16,
                type: 'kick-off',
                loserBracket: true
            })
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 32,
                type: 'champions-league'
            })
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 8,
                type: 'kick-off',
                strictCastlePick: true
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);

        expect(
            getRequiredTierForTournamentConfig({
                maxPlayers: 8,
                type: 'kick-off',
                hotaMatchRegulations: true
            })
        ).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);
    });
});

describe('hasHostTierAccess', () => {
    test('admins always have access', () => {
        expect(hasHostTierAccess(null, HOST_PLAN_TIER_IDS.ALL_ACCESS_20, true, NOW)).toBe(true);
    });

    test('free tier is open to everyone', () => {
        expect(hasHostTierAccess(null, HOST_PLAN_TIER_IDS.FREE, false, NOW)).toBe(true);
    });

    test('standard tier needs a standard or all-access pass', () => {
        expect(
            hasHostTierAccess(
                { passes: { standard_10: 0, all_access_20: 0 } },
                HOST_PLAN_TIER_IDS.STANDARD_10,
                false,
                NOW
            )
        ).toBe(false);
        expect(
            hasHostTierAccess(
                { passes: { standard_10: 1, all_access_20: 0 } },
                HOST_PLAN_TIER_IDS.STANDARD_10,
                false,
                NOW
            )
        ).toBe(true);
        expect(
            hasHostTierAccess(
                { passes: { standard_10: 0, all_access_20: 1 } },
                HOST_PLAN_TIER_IDS.STANDARD_10,
                false,
                NOW
            )
        ).toBe(true);
    });

    test('all-access tier needs all-access pass or pro', () => {
        expect(
            hasHostTierAccess(
                { passes: { standard_10: 2, all_access_20: 0 } },
                HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
                false,
                NOW
            )
        ).toBe(false);
        expect(
            hasHostTierAccess(
                { passes: { standard_10: 0, all_access_20: 1 } },
                HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
                false,
                NOW
            )
        ).toBe(true);
    });
});

describe('host plan form selectors', () => {
    test('canSelectTournamentTypeBaseline blocks premium formats without passes', () => {
        expect(canSelectTournamentTypeBaseline(null, 'kick-off', false, NOW)).toBe(true);
        expect(canSelectTournamentTypeBaseline(null, 'swiss', false, NOW)).toBe(false);
        expect(
            canSelectTournamentTypeBaseline({ passes: { standard_10: 1, all_access_20: 0 } }, 'swiss', false, NOW)
        ).toBe(true);
        expect(canSelectTournamentTypeBaseline(null, 'champions-league', false, NOW)).toBe(false);
    });

    test('canSelectKickOffMaxPlayers allows 4 free but locks 8+ without passes', () => {
        expect(canSelectKickOffMaxPlayers(null, 4, false, NOW)).toBe(true);
        expect(canSelectKickOffMaxPlayers(null, 8, false, NOW)).toBe(false);
        expect(canSelectKickOffMaxPlayers(null, 16, false, NOW)).toBe(false);
        expect(canSelectKickOffMaxPlayers({ passes: { standard_10: 1, all_access_20: 0 } }, 16, false, NOW)).toBe(true);
    });
});

describe('canAssignTournamentSeason', () => {
    const activePro = {
        subscription: {
            tier: HOST_PLAN_TIER_IDS.PRO_49,
            status: 'active',
            currentPeriodEnd: NOW + 86_400_000
        }
    };

    test('requires $20 All-Access pass, Pro, or admin', () => {
        expect(canAssignTournamentSeason(null, true, NOW)).toBe(true);
        expect(canAssignTournamentSeason(activePro, false, NOW)).toBe(true);
        expect(canAssignTournamentSeason({ passes: { standard_10: 0, all_access_20: 1 } }, false, NOW)).toBe(true);
        expect(canAssignTournamentSeason({ passes: { standard_10: 3, all_access_20: 0 } }, false, NOW)).toBe(false);
        expect(canAssignTournamentSeason(null, false, NOW)).toBe(false);
    });
});

describe('canUseSeasonCupPoints', () => {
    const activePro = {
        subscription: {
            tier: HOST_PLAN_TIER_IDS.PRO_49,
            status: 'active',
            currentPeriodEnd: NOW + 86_400_000
        }
    };

    test('admins and active Pro subscribers can use season cup points', () => {
        expect(canUseSeasonCupPoints(null, true, NOW)).toBe(true);
        expect(canUseSeasonCupPoints(activePro, false, NOW)).toBe(true);
        expect(canUseSeasonCupPoints({ passes: { standard_10: 5, all_access_20: 1 } }, false, NOW)).toBe(false);
        expect(canUseSeasonCupPoints(null, false, NOW)).toBe(false);
    });
});

describe('hasActiveProSubscription', () => {
    const activeSub = {
        subscription: {
            tier: HOST_PLAN_TIER_IDS.PRO_49,
            status: 'active',
            currentPeriodEnd: NOW + 86_400_000
        }
    };

    test('active pro when status is active and period end is in the future', () => {
        expect(hasActiveProSubscription(activeSub, NOW)).toBe(true);
    });

    test('inactive when period ended', () => {
        expect(
            hasActiveProSubscription(
                {
                    subscription: {
                        tier: HOST_PLAN_TIER_IDS.PRO_49,
                        status: 'active',
                        currentPeriodEnd: NOW - 1
                    }
                },
                NOW
            )
        ).toBe(false);
    });

    test('inactive when status is cancelled, expired, or past_due', () => {
        for (const status of ['cancelled', 'expired', 'past_due']) {
            expect(
                hasActiveProSubscription(
                    {
                        subscription: {
                            tier: HOST_PLAN_TIER_IDS.PRO_49,
                            status,
                            currentPeriodEnd: NOW + 86_400_000
                        }
                    },
                    NOW
                )
            ).toBe(false);
        }
    });
});

describe('canCreateTournamentWithEntitlements', () => {
    test('free configuration needs no passes', () => {
        expect(canCreateTournamentWithEntitlements(null, { maxPlayers: 4, type: 'kick-off' }, false, NOW)).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.FREE,
            consumptionSource: HOST_PLAN_TIER_IDS.FREE
        });
    });

    test('admin bypasses pass and subscription requirements', () => {
        expect(
            canCreateTournamentWithEntitlements(
                null,
                { maxPlayers: 64, type: 'champions-league', matcherinoUrl: 'https://matcherino.com/t/x' },
                true,
                NOW
            )
        ).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
            consumptionSource: null
        });
    });

    test('active pro subscription covers standard and all-access configs without consuming passes', () => {
        const entitlements = {
            passes: { standard_10: 0, all_access_20: 0 },
            subscription: {
                tier: HOST_PLAN_TIER_IDS.PRO_49,
                status: 'active',
                currentPeriodEnd: NOW + 3_600_000
            }
        };

        expect(
            canCreateTournamentWithEntitlements(entitlements, { maxPlayers: 24, type: 'swiss' }, false, NOW)
        ).toMatchObject({
            allowed: true,
            consumptionSource: HOST_PLAN_TIER_IDS.PRO_49
        });

        expect(
            canCreateTournamentWithEntitlements(
                entitlements,
                { maxPlayers: 48, type: 'cs-swiss', matcherinoUrl: 'https://matcherino.com/t/y' },
                false,
                NOW
            )
        ).toMatchObject({
            allowed: true,
            consumptionSource: HOST_PLAN_TIER_IDS.PRO_49
        });
    });

    test('expired pro does not bypass; standard pass is consumed', () => {
        const entitlements = {
            passes: { standard_10: 2, all_access_20: 0 },
            subscription: {
                tier: HOST_PLAN_TIER_IDS.PRO_49,
                status: 'active',
                currentPeriodEnd: NOW - 1000
            }
        };

        expect(
            canCreateTournamentWithEntitlements(entitlements, { maxPlayers: 16, type: 'kick-off' }, false, NOW)
        ).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.STANDARD_10,
            consumptionSource: HOST_PLAN_TIER_IDS.STANDARD_10
        });
    });

    test('fallback: standard tier consumes all_access_20 when standard_10 balance is zero', () => {
        const entitlements = { passes: { standard_10: 0, all_access_20: 1 } };

        expect(
            canCreateTournamentWithEntitlements(entitlements, { maxPlayers: 20, type: 'league' }, false, NOW)
        ).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.STANDARD_10,
            consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
        });
    });

    test('denied without passes when standard tier required', () => {
        const result = canCreateTournamentWithEntitlements(
            { passes: { standard_10: 0, all_access_20: 0 } },
            { maxPlayers: 16, type: 'swiss' },
            false,
            NOW
        );

        expect(result.allowed).toBe(false);
        expect(result.requiredTier).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);
        expect(result.consumptionSource).toBeNull();
        expect(result.reason).toMatch(/Standard/i);
    });

    test('denied without all-access pass when all-access tier required', () => {
        const result = canCreateTournamentWithEntitlements(
            { passes: { standard_10: 5, all_access_20: 0 } },
            { maxPlayers: 8, type: 'kick-off', requireHostConfirmation: true },
            false,
            NOW
        );

        expect(result.allowed).toBe(false);
        expect(result.requiredTier).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);
        expect(result.consumptionSource).toBeNull();
        expect(result.reason).toMatch(/All-Access|Pro/i);
    });

    test('all-access tier uses all_access_20 pass directly', () => {
        expect(
            canCreateTournamentWithEntitlements(
                { passes: { standard_10: 0, all_access_20: 3 } },
                { maxPlayers: 40, type: 'kick-off' },
                false,
                NOW
            )
        ).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
            consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
        });
    });
});

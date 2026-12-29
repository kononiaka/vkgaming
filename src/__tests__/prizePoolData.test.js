import { parseMatcherinoBountyPayload } from '../utils/matcherino';
import {
    buildDonatablePrizePoolEntries,
    buildPrizePoolEntry,
    buildPrizePoolEntryFromSources,
    buildPrizePoolEntries,
    filterDonationTargetIds,
    getFundingProgress,
    getManualPrizePoolAmountUsd,
    getPrizePoolHistoryEntries,
    getTournamentPrizePoolBalanceUsd,
    normalizeManualSupporters,
    getTournamentCollectedUsd,
    getTournamentFundingGoalUsd,
    hasSecuredPoolFunding,
    HOST_SEED_POOL_SHARE,
    isLiveFundableTournament,
    normalizeDonationToUsd,
    PUBLIC_DONATION_POOL_SHARE,
    PRIZE_POOL_DONATION_SHARE,
    resolveDonationTargetIds,
    splitHostSeedPayment,
    splitPublicDonation
} from '../utils/prizePoolData';

describe('prizePoolData', () => {
    test('detects live fundable tournaments with secured pool funding', () => {
        expect(
            isLiveFundableTournament({
                status: 'Started!',

                isPublic: true,

                poolFunded: true
            })
        ).toBe(true);

        expect(
            isLiveFundableTournament({
                status: 'Registration Started',

                isPublic: true,

                communityFundingUsd: 50
            })
        ).toBe(true);

        expect(
            isLiveFundableTournament({
                status: 'Registration Started',

                isPublic: true,

                communityFundingUsd: 0
            })
        ).toBe(false);

        expect(
            isLiveFundableTournament({
                status: 'Tournament Finished',

                isPublic: true,

                poolFunded: true
            })
        ).toBe(false);
    });

    test('hasSecuredPoolFunding accepts poolFunded flag or collected balance', () => {
        expect(hasSecuredPoolFunding({ poolFunded: true })).toBe(true);

        expect(hasSecuredPoolFunding({ communityFundingUsd: 10 })).toBe(true);

        expect(hasSecuredPoolFunding({ communityFundingUsd: 0 })).toBe(false);
    });

    test('normalizes UAH donations to USD', () => {
        expect(normalizeDonationToUsd(410, 'UAH')).toBeCloseTo(10, 2);
    });

    test('builds prize pool entries for all open and live public cups', () => {
        const entries = buildPrizePoolEntries({
            cup1: {
                name: 'Top League',

                status: 'Started!',

                isPublic: true,

                totalPrizeUsd: 1000,

                communityFundingUsd: 250
            },

            cup2: {
                name: 'League A',

                status: 'Started!',

                isPublic: true,

                fundingGoalUsd: 500,

                poolFunded: true
            },

            cup3: {
                name: 'Unfunded Cup',

                status: 'Registration Started',

                isPublic: true,

                totalPrizeUsd: 300
            }
        });

        expect(entries).toHaveLength(3);

        expect(entries[0].name).toBe('Top League');

        expect(entries[0].collected).toBe(250);

        expect(entries[0].collectedLabel).toBe('Collected $250.0');

        // 250 vs expected pool from $1000 (95% = $950) → 26%
        expect(entries[0].progressPct).toBe(26);

        expect(entries[0].statusLabel).toBe('In progress');

        const leagueA = entries.find((entry) => entry.name === 'League A');

        expect(leagueA.collectedLabel).toBe('Collected $0.0');

        expect(leagueA.progressPct).toBe(0);

        const unfunded = entries.find((entry) => entry.name === 'Unfunded Cup');

        expect(unfunded.statusLabel).toBe('Registration open');

        expect(unfunded.progressPct).toBe(0);
    });

    test('uses collected amount in prize pool entry', () => {
        const entry = buildPrizePoolEntry(
            {
                name: 'Summer Cup',

                status: 'Started!',

                fundingGoalUsd: 2000,

                communityFundingUsd: 700
            },

            'summer'
        );

        expect(entry.collected).toBe(700);

        expect(entry.collectedLabel).toBe('Collected $700.0');

        expect(entry.recentFunding).toEqual([]);

        // 700 vs expected pool from $2000 seed (95% = $1900) → 37%
        expect(
            getFundingProgress(
                getTournamentCollectedUsd({ communityFundingUsd: 700 }),
                getTournamentFundingGoalUsd({ fundingGoalUsd: 2000 })
            )
        ).toBe(37);
    });

    test('includes recentFunding from prize pool history on prize pool entries', () => {
        const entry = buildPrizePoolEntry(
            {
                name: 'Funded Cup',
                status: 'Started!',
                isPublic: true,
                communityFundingUsd: 12.2,
                prizePoolHistory: {
                    a: {
                        type: 'donation',
                        provider: 'matcherino',
                        donorUsername: 'Alice',
                        amountUsd: 9,
                        grossUsd: 10,
                        at: '2026-07-20T12:00:00.000Z'
                    },
                    b: {
                        type: 'host_seed',
                        provider: 'stripe',
                        donorUsername: 'Host',
                        amountUsd: 4.8,
                        paidUsd: 5,
                        at: '2026-07-19T12:00:00.000Z'
                    },
                    c: {
                        type: 'donation',
                        provider: 'matcherino',
                        donorUsername: 'Bob',
                        amountUsd: 2.7,
                        grossUsd: 3,
                        at: '2026-07-21T12:00:00.000Z'
                    },
                    d: {
                        type: 'donation',
                        provider: 'donationalerts',
                        donorUsername: 'Older',
                        amountUsd: 1,
                        grossUsd: 1.2,
                        at: '2026-07-18T12:00:00.000Z'
                    }
                }
            },
            'funded'
        );

        expect(entry.recentFunding).toHaveLength(3);
        expect(entry.recentFunding.map((gift) => gift.id)).toEqual(['c', 'a', 'b']);
        expect(entry.recentFunding.every((gift) => !gift.detail.includes('Stripe'))).toBe(true);
        expect(entry.recentFunding[0]).toMatchObject({
            amountLabel: '+$2.7',
            detail: expect.stringContaining('Bob')
        });
        expect(entry.recentFunding[0].whenLabel).toBeTruthy();
    });

    test('includes roster and placement preview on prize pool entries', () => {
        const entry = buildPrizePoolEntry(
            {
                name: 'Funded Cup',
                status: 'Started!',
                isPublic: true,
                maxPlayers: 8,
                communityFundingUsd: 12,
                players: {
                    a: { name: 'Alice' },
                    b: { name: 'Bob' }
                }
            },
            'funded'
        );

        expect(entry.playersLabel).toBe('2/8');
        expect(entry.bracketLink).toBe('/tournaments/homm3/funded');
        expect(entry.placementPrizes.map((row) => row.amountUsd)).toEqual([7, 4, 1]);
    });

    test('formats Matcherino prize pool sidebar labels from cent-based API amounts', () => {
        const matcherinoLive = parseMatcherinoBountyPayload({
            body: {
                id: 229341,
                title: 'Tournament 229341',
                balance: 500,
                goal: 1000,
                status: 'live',
                transactions: []
            }
        });

        const entry = buildPrizePoolEntryFromSources(
            {
                name: 'Tournament 229341',
                status: 'Registration Started',
                isPublic: true,
                matcherinoUrl: 'https://matcherino.com/tournaments/229341'
            },
            '229341',
            matcherinoLive
        );

        expect(entry.collected).toBe(5);
        expect(entry.goalUsd).toBe(10);
        expect(entry.collectedLabel).toBe('$5.0 of $10.0');
        expect(entry.progressPct).toBe(50);
    });

    test('falls back to manual prizePoolAmount and supporters when no matcherino live data', () => {
        const tournament = {
            prizePoolAmount: 42.5,
            supporters: [{ nickname: 'Legend', amountUsd: 10, message: 'gg' }]
        };

        expect(getManualPrizePoolAmountUsd(tournament)).toBe(42.5);
        expect(normalizeManualSupporters(tournament)[0]).toMatchObject({ nickname: 'Legend', message: 'gg' });
        expect(getTournamentPrizePoolBalanceUsd(tournament, null)).toBe(42.5);

        const entry = buildPrizePoolEntry(
            {
                ...tournament,
                name: 'Archive',
                status: 'Finished',
                isPublic: true,
                fundingGoalUsd: 50
            },
            'arch'
        );
        expect(entry.collected).toBe(42.5);
        expect(entry.recentFunding[0]).toMatchObject({ detail: 'Legend', message: 'gg' });
    });

    test('full host seed fills the progress bar to 100%', () => {
        const goalUsd = 5;
        const { poolUsd } = splitHostSeedPayment(goalUsd);
        expect(getFundingProgress(poolUsd, goalUsd)).toBe(100);
    });

    test('uses 90/10 public donation split and 95/5 host seed split', () => {
        expect(PUBLIC_DONATION_POOL_SHARE).toBe(0.9);

        expect(PRIZE_POOL_DONATION_SHARE).toBe(0.9);

        expect(HOST_SEED_POOL_SHARE).toBe(0.95);

        expect(splitPublicDonation(100)).toEqual({ poolUsd: 90, platformUsd: 10 });

        expect(splitHostSeedPayment(100)).toEqual({ poolUsd: 95, platformUsd: 5 });
    });

    test('buildDonatablePrizePoolEntries only includes funded live public cups', () => {
        const entries = buildDonatablePrizePoolEntries({
            funded: {
                name: 'Top League',

                status: 'Started!',

                isPublic: true,

                communityFundingUsd: 100
            },

            unfunded: {
                name: 'Open Cup',

                status: 'Registration Started',

                isPublic: true
            }
        });

        expect(entries).toHaveLength(1);

        expect(entries[0].name).toBe('Top League');
    });

    test('resolveDonationTargetIds keeps valid saved ids or falls back to all donatable cups', () => {
        expect(filterDonationTargetIds(['cup1', 'cup2'], ['cup1', 'cup3'])).toEqual(['cup1']);

        expect(resolveDonationTargetIds(['missing'], ['cup1', 'cup2'])).toEqual(['cup1', 'cup2']);

        expect(resolveDonationTargetIds(['cup2'], ['cup1', 'cup2'])).toEqual(['cup2']);
    });

    test('getPrizePoolHistoryEntries lists donations newest first and falls back to host seed', () => {
        const withLedger = getPrizePoolHistoryEntries({
            prizePoolHistory: {
                a: {
                    type: 'donation',
                    provider: 'bmc',
                    donorUsername: 'Alice',
                    amountUsd: 9,
                    grossUsd: 10,
                    at: '2026-08-01T12:00:00.000Z'
                },
                b: {
                    type: 'donation',
                    provider: 'donationalerts',
                    donorUsername: 'Bob',
                    amountUsd: 4.5,
                    grossUsd: 5,
                    splitAcross: 2,
                    targeted: true,
                    at: '2026-08-02T12:00:00.000Z'
                }
            }
        });

        expect(withLedger).toHaveLength(0);

        const poolFunding = getPrizePoolHistoryEntries({
            prizePoolHistory: {
                a: {
                    type: 'donation',
                    provider: 'matcherino',
                    donorUsername: 'Carol',
                    amountUsd: 20,
                    at: '2026-08-03T12:00:00.000Z'
                }
            }
        });
        expect(poolFunding).toHaveLength(1);
        expect(poolFunding[0].detail).toBe('Carol');
        expect(poolFunding[0].detail).not.toContain('Stripe');

        const legacy = getPrizePoolHistoryEntries({
            poolFunded: true,
            poolFundedAt: '2026-07-01T10:00:00.000Z',
            hostSeedPaidUsd: 100,
            createdBy: 'Host'
        });
        expect(legacy).toHaveLength(1);
        expect(legacy[0].type).toBe('host_seed');
        expect(legacy[0].amountUsd).toBe(95);
        expect(legacy[0].detail).toContain('estimated');
    });
});

import {
    consumeEntitlementForTournament,
    gateAfterStandardPassContention,
    getTournamentCreationEntitlementState,
    getUpgradeCtaLabel,
    passFieldToConsumeForGate,
    resolveHostPlanTier,
    runPassDecrementTransaction,
    tournamentConfigToEntitlementConfig
} from '../api/hostEntitlements';
import { canCreateTournamentWithEntitlements, HOST_PLAN_TIER_IDS } from '../config/hostPlans';

const NOW = 1_700_000_000_000;

const swissConfig = { maxPlayers: 16, type: 'swiss' };
const allAccessConfig = { maxPlayers: 8, type: 'kick-off', requireHostConfirmation: true };

describe('resolveHostPlanTier', () => {
    test('maps consumption sources and admin bypass', () => {
        expect(
            resolveHostPlanTier(
                canCreateTournamentWithEntitlements(null, { maxPlayers: 8, type: 'kick-off' }, false, NOW),
                false
            )
        ).toBe(HOST_PLAN_TIER_IDS.FREE);

        expect(
            resolveHostPlanTier(
                canCreateTournamentWithEntitlements(
                    {
                        subscription: {
                            tier: HOST_PLAN_TIER_IDS.PRO_49,
                            status: 'active',
                            currentPeriodEnd: NOW + 1000
                        }
                    },
                    swissConfig,
                    false,
                    NOW
                ),
                false
            )
        ).toBe(HOST_PLAN_TIER_IDS.PRO_49);

        expect(
            resolveHostPlanTier(
                canCreateTournamentWithEntitlements(null, allAccessConfig, true, NOW),
                true
            )
        ).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);
    });
});

describe('getTournamentCreationEntitlementState', () => {
    test('surfaces upgrade CTA when passes are missing', () => {
        const state = getTournamentCreationEntitlementState(
            { passes: { standard_10: 0, all_access_20: 0 } },
            swissConfig,
            false,
            NOW
        );

        expect(state.allowed).toBe(false);
        expect(state.upgradeCtaLabel).toBe(getUpgradeCtaLabel(HOST_PLAN_TIER_IDS.STANDARD_10));
    });
});

describe('tournamentConfigToEntitlementConfig', () => {
    test('treats Matcherino URL as waitlist / pro gating', () => {
        const cfg = tournamentConfigToEntitlementConfig({
            maxPlayers: 8,
            type: 'kick-off',
            matcherinoUrl: 'https://matcherino.com/t/event/abc'
        });

        expect(cfg.matcherinoUrl).toBe('https://matcherino.com/t/event/abc');
        expect(cfg.requireHostConfirmation).toBe(true);
    });
});

describe('runPassDecrementTransaction', () => {
    test('commits when conditional PUT succeeds', async () => {
        const fetchImpl = jest
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                headers: { get: () => '"etag-1"' },
                json: async () => 2
            })
            .mockResolvedValueOnce({ ok: true, status: 200 });

        const result = await runPassDecrementTransaction('uid-1', 'standard_10', fetchImpl);

        expect(result).toMatchObject({ committed: true, passKey: 'standard_10', nextBalance: 1 });
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(fetchImpl.mock.calls[1][1].headers['If-Match']).toBe('"etag-1"');
        expect(fetchImpl.mock.calls[1][1].body).toBe('1');
    });

    test('retries on HTTP 412 etag mismatch', async () => {
        const fetchImpl = jest
            .fn()
            .mockResolvedValueOnce({
                ok: true,
                headers: { get: () => '"etag-a"' },
                json: async () => 1
            })
            .mockResolvedValueOnce({ ok: false, status: 412 })
            .mockResolvedValueOnce({
                ok: true,
                headers: { get: () => '"etag-b"' },
                json: async () => 1
            })
            .mockResolvedValueOnce({ ok: true, status: 200 });

        const result = await runPassDecrementTransaction('uid-1', 'all_access_20', fetchImpl);

        expect(result.committed).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(4);
    });

    test('aborts when balance is zero', async () => {
        const fetchImpl = jest.fn().mockResolvedValueOnce({
            ok: true,
            headers: { get: () => '"etag-z"' },
            json: async () => 0
        });

        const result = await runPassDecrementTransaction('uid-1', 'standard_10', fetchImpl);

        expect(result).toMatchObject({ committed: false, reason: 'insufficient_balance' });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });
});

describe('gateAfterStandardPassContention', () => {
    test('falls back to all_access_20 when standard balance is exhausted', () => {
        const gate = gateAfterStandardPassContention(
            { passes: { standard_10: 0, all_access_20: 2 } },
            swissConfig,
            NOW
        );

        expect(gate).toEqual({
            allowed: true,
            requiredTier: HOST_PLAN_TIER_IDS.STANDARD_10,
            consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
        });
    });
});

describe('consumeEntitlementForTournament', () => {
    const baseDeps = (entitlements, decrementImpl) => ({
        now: NOW,
        fetchEntitlements: jest.fn().mockResolvedValue(entitlements),
        decrementPass: decrementImpl || jest.fn().mockResolvedValue({ committed: true, passKey: 'standard_10' })
    });

    test('free configuration does not decrement passes', async () => {
        const decrementPass = jest.fn();
        const result = await consumeEntitlementForTournament(
            'uid-1',
            { maxPlayers: 8, type: 'kick-off' },
            false,
            { ...baseDeps(null, decrementPass) }
        );

        expect(result).toMatchObject({
            ok: true,
            hostPlanTier: HOST_PLAN_TIER_IDS.FREE,
            consumptionSource: HOST_PLAN_TIER_IDS.FREE
        });
        expect(decrementPass).not.toHaveBeenCalled();
    });

    test('active pro subscription stamps pro_49 without decrement', async () => {
        const entitlements = {
            passes: { standard_10: 0, all_access_20: 0 },
            subscription: {
                tier: HOST_PLAN_TIER_IDS.PRO_49,
                status: 'active',
                currentPeriodEnd: NOW + 5000
            }
        };
        const decrementPass = jest.fn();

        const result = await consumeEntitlementForTournament('uid-1', swissConfig, false, {
            ...baseDeps(entitlements, decrementPass)
        });

        expect(result).toMatchObject({
            ok: true,
            hostPlanTier: HOST_PLAN_TIER_IDS.PRO_49,
            consumptionSource: HOST_PLAN_TIER_IDS.PRO_49
        });
        expect(decrementPass).not.toHaveBeenCalled();
    });

    test('admin bypass skips pass decrement but stamps elevated tier', async () => {
        const decrementPass = jest.fn();
        const result = await consumeEntitlementForTournament('uid-1', allAccessConfig, true, {
            ...baseDeps(null, decrementPass)
        });

        expect(result.ok).toBe(true);
        expect(result.hostPlanTier).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);
        expect(decrementPass).not.toHaveBeenCalled();
    });

    test('consumes standard_10 pass for standard-tier configs', async () => {
        const entitlements = { passes: { standard_10: 1, all_access_20: 0 } };
        const decrementPass = jest.fn().mockResolvedValue({ committed: true, passKey: 'standard_10' });

        const result = await consumeEntitlementForTournament('uid-1', swissConfig, false, {
            ...baseDeps(entitlements, decrementPass)
        });

        expect(passFieldToConsumeForGate(canCreateTournamentWithEntitlements(entitlements, swissConfig, false, NOW))).toBe(
            'standard_10'
        );
        expect(decrementPass).toHaveBeenCalledWith('uid-1', 'standard_10');
        expect(result).toMatchObject({
            ok: true,
            hostPlanTier: HOST_PLAN_TIER_IDS.STANDARD_10,
            passConsumed: 'standard_10'
        });
    });

    test('consumes all_access_20 when required tier is all-access', async () => {
        const entitlements = { passes: { standard_10: 5, all_access_20: 1 } };
        const decrementPass = jest.fn().mockResolvedValue({ committed: true, passKey: 'all_access_20' });

        const result = await consumeEntitlementForTournament('uid-1', allAccessConfig, false, {
            ...baseDeps(entitlements, decrementPass)
        });

        expect(decrementPass).toHaveBeenCalledWith('uid-1', 'all_access_20');
        expect(result.hostPlanTier).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);
    });

    test('fallback: standard contention consumes all_access_20 pass', async () => {
        const entitlements = { passes: { standard_10: 0, all_access_20: 1 } };
        const fetchEntitlements = jest
            .fn()
            .mockResolvedValueOnce({ passes: { standard_10: 1, all_access_20: 1 } })
            .mockResolvedValueOnce(entitlements);
        const decrementPass = jest
            .fn()
            .mockResolvedValueOnce({ committed: false, reason: 'insufficient_balance' })
            .mockResolvedValueOnce({ committed: true, passKey: 'all_access_20' });

        const result = await consumeEntitlementForTournament('uid-1', swissConfig, false, {
            now: NOW,
            fetchEntitlements,
            decrementPass
        });

        expect(decrementPass.mock.calls).toEqual([
            ['uid-1', 'standard_10'],
            ['uid-1', 'all_access_20']
        ]);
        expect(result).toMatchObject({
            ok: true,
            hostPlanTier: HOST_PLAN_TIER_IDS.ALL_ACCESS_20,
            passConsumed: 'all_access_20'
        });
    });

    test('denied when no entitlements satisfy configuration', async () => {
        const result = await consumeEntitlementForTournament(
            'uid-1',
            swissConfig,
            false,
            baseDeps({ passes: { standard_10: 0, all_access_20: 0 } })
        );

        expect(result.ok).toBe(false);
        expect(result.requiredTier).toBe(HOST_PLAN_TIER_IDS.STANDARD_10);
    });
});
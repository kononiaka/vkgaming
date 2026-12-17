import { firebaseDbUrl } from '../config/firebase';
import { authFetch } from './authFetch';
import {
    canCreateTournamentWithEntitlements,
    getPassBalances,
    HOST_PLAN_TIER_IDS,
    normalizeTournamentEntitlementConfig
} from '../config/hostPlans';
import { hotaRulesFormUsesMatchRegulations } from '../utils/hotaTemplatePresets';

const MAX_TRANSACTION_ATTEMPTS = 10;

const PASS_FIELD_BY_SOURCE = Object.freeze({
    [HOST_PLAN_TIER_IDS.STANDARD_10]: 'standard_10',
    [HOST_PLAN_TIER_IDS.ALL_ACCESS_20]: 'all_access_20'
});

/**
 * @param {ReturnType<typeof canCreateTournamentWithEntitlements>} gate
 * @param {boolean} isAdmin
 * @returns {'free' | 'standard_10' | 'all_access_20' | 'pro_49'}
 */
export function resolveHostPlanTier(gate, isAdmin = false) {
    if (isAdmin) {
        return gate.requiredTier === HOST_PLAN_TIER_IDS.FREE
            ? HOST_PLAN_TIER_IDS.FREE
            : HOST_PLAN_TIER_IDS.ALL_ACCESS_20;
    }

    if (
        gate.consumptionSource === HOST_PLAN_TIER_IDS.PRO_49 ||
        gate.consumptionSource === HOST_PLAN_TIER_IDS.FREE ||
        gate.consumptionSource === HOST_PLAN_TIER_IDS.STANDARD_10 ||
        gate.consumptionSource === HOST_PLAN_TIER_IDS.ALL_ACCESS_20
    ) {
        return gate.consumptionSource;
    }

    return gate.requiredTier;
}

/**
 * Build entitlement config from tournament creation form state.
 * Matcherino URLs enable host waitlist behavior (same as requireHostConfirmation for gating).
 * @param {object} formState
 */
export function tournamentConfigToEntitlementConfig(formState) {
    const matcherino = typeof formState.matcherinoUrl === 'string' ? formState.matcherinoUrl.trim() : '';
    const waitlistMode = formState.requireHostConfirmation === true || matcherino.length > 0;

    return normalizeTournamentEntitlementConfig({
        maxPlayers: formState.maxPlayers,
        type: formState.type,
        matcherinoUrl: matcherino,
        requireHostConfirmation: waitlistMode,
        loserBracket: formState.loserBracket === true,
        strictCastlePick: formState.strictCastlePick === true,
        minRating: formState.minRating,
        hotaMatchRegulations: hotaRulesFormUsesMatchRegulations(formState)
    });
}

/**
 * @param {object} [entitlements]
 * @param {object} tournamentConfig
 * @param {boolean} [isAdmin]
 * @param {number} [now]
 */
export function getTournamentCreationEntitlementState(
    entitlements,
    tournamentConfig,
    isAdmin = false,
    now = Date.now()
) {
    const gate = canCreateTournamentWithEntitlements(entitlements, tournamentConfig, isAdmin, now);
    return {
        ...gate,
        hostPlanTier: gate.allowed ? resolveHostPlanTier(gate, isAdmin) : null,
        upgradeCtaLabel: getUpgradeCtaLabel(gate.requiredTier)
    };
}

/**
 * @param {'free' | 'standard_10' | 'all_access_20'} requiredTier
 */
export function getUpgradeCtaLabel(requiredTier) {
    if (requiredTier === HOST_PLAN_TIER_IDS.STANDARD_10) {
        return 'Unlock with $10 Pass / $20 Pass / $49 Pro';
    }
    if (requiredTier === HOST_PLAN_TIER_IDS.ALL_ACCESS_20) {
        return 'Unlock with $20 Pass / $49 Pro';
    }
    return 'Unlock host plans';
}

/**
 * @param {string} uid
 */
export async function fetchUserEntitlements(uid) {
    const response = await authFetch(firebaseDbUrl(`users/${uid}/entitlements.json`));
    if (!response.ok) {
        if (response.status === 404) {
            return null;
        }
        throw new Error(`Failed to load entitlements (${response.status})`);
    }
    const payload = await response.json();
    return payload === null ? null : payload;
}

/**
 * Atomic decrement of a single pass counter (Firebase RTDB conditional PUT / ETag transaction).
 * @param {string} uid
 * @param {'standard_10' | 'all_access_20'} passKey
 * @param {(url: string, init?: RequestInit) => Promise<Response>} [fetchImpl]
 */
export async function runPassDecrementTransaction(uid, passKey, fetchImpl = authFetch) {
    const url = firebaseDbUrl(`users/${uid}/entitlements/passes/${passKey}.json`);

    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
        const readResponse = await fetchImpl(url, {
            headers: { 'X-Firebase-ETag': 'true' }
        });

        if (!readResponse.ok) {
            return { committed: false, reason: 'read_failed', status: readResponse.status };
        }

        const etag = readResponse.headers.get('ETag');
        if (!etag) {
            return { committed: false, reason: 'missing_etag' };
        }

        const currentRaw = await readResponse.json();
        const currentValue = Math.max(0, Number(currentRaw) || 0);
        if (currentValue <= 0) {
            return { committed: false, reason: 'insufficient_balance', passKey, balance: currentValue };
        }

        const nextValue = currentValue - 1;
        const writeResponse = await fetchImpl(url, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'If-Match': etag
            },
            body: JSON.stringify(nextValue)
        });

        if (writeResponse.ok) {
            return { committed: true, passKey, previousBalance: currentValue, nextBalance: nextValue };
        }

        if (writeResponse.status === 412) {
            continue;
        }

        return { committed: false, reason: 'write_failed', status: writeResponse.status };
    }

    return { committed: false, reason: 'contention_exhausted' };
}

/**
 * Pure planning step: which pass field (if any) must be decremented after a successful gate check.
 * @param {ReturnType<typeof canCreateTournamentWithEntitlements>} gate
 * @returns {'standard_10' | 'all_access_20' | null}
 */
export function passFieldToConsumeForGate(gate) {
    if (!gate.allowed) {
        return null;
    }
    if (
        gate.consumptionSource === HOST_PLAN_TIER_IDS.STANDARD_10 ||
        gate.consumptionSource === HOST_PLAN_TIER_IDS.ALL_ACCESS_20
    ) {
        return PASS_FIELD_BY_SOURCE[gate.consumptionSource];
    }
    return null;
}

/**
 * After a failed standard pass decrement, re-evaluate whether an all-access pass can satisfy standard tier.
 * @param {object} entitlements
 * @param {object} tournamentConfig
 * @param {number} now
 */
export function gateAfterStandardPassContention(entitlements, tournamentConfig, now = Date.now()) {
    const balances = getPassBalances(entitlements);
    if (balances.standard_10 > 0) {
        return canCreateTournamentWithEntitlements(entitlements, tournamentConfig, false, now);
    }

    if (balances.all_access_20 > 0) {
        const requiredTier = canCreateTournamentWithEntitlements(
            entitlements,
            tournamentConfig,
            false,
            now
        ).requiredTier;
        if (requiredTier === HOST_PLAN_TIER_IDS.STANDARD_10) {
            return {
                allowed: true,
                requiredTier,
                consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
            };
        }
    }

    return canCreateTournamentWithEntitlements(entitlements, tournamentConfig, false, now);
}

/**
 * Consume host entitlements for a new tournament using atomic pass decrements.
 * @param {string} uid
 * @param {object} tournamentConfig — raw or normalized tournament entitlement config
 * @param {boolean} [isAdmin]
 * @param {{
 *   now?: number,
 *   fetchEntitlements?: (uid: string) => Promise<object|null>,
 *   decrementPass?: typeof runPassDecrementTransaction
 * }} [deps]
 */
export async function consumeEntitlementForTournament(uid, tournamentConfig, isAdmin = false, deps = {}) {
    const now = deps.now ?? Date.now();
    const fetchEntitlements = deps.fetchEntitlements ?? fetchUserEntitlements;
    const decrementPass = deps.decrementPass ?? runPassDecrementTransaction;

    const config = normalizeTournamentEntitlementConfig(tournamentConfig);
    const initialEntitlements = uid ? await fetchEntitlements(uid) : null;
    let gate = canCreateTournamentWithEntitlements(initialEntitlements, config, isAdmin, now);

    if (!gate.allowed) {
        return {
            ok: false,
            requiredTier: gate.requiredTier,
            consumptionSource: gate.consumptionSource,
            reason: gate.reason || 'Insufficient tournament management entitlements for this configuration.'
        };
    }

    const hostPlanTierWithoutConsume = resolveHostPlanTier(gate, isAdmin);
    const passField = passFieldToConsumeForGate(gate);

    if (!passField) {
        return {
            ok: true,
            hostPlanTier: hostPlanTierWithoutConsume,
            requiredTier: gate.requiredTier,
            consumptionSource: gate.consumptionSource
        };
    }

    let consumeField = passField;
    let transaction = await decrementPass(uid, consumeField);

    if (
        !transaction.committed &&
        consumeField === 'standard_10' &&
        (transaction.reason === 'insufficient_balance' || transaction.reason === 'contention_exhausted')
    ) {
        const refreshed = await fetchEntitlements(uid);
        gate = gateAfterStandardPassContention(refreshed, config, now);

        if (!gate.allowed || gate.consumptionSource !== HOST_PLAN_TIER_IDS.ALL_ACCESS_20) {
            return {
                ok: false,
                requiredTier: gate.requiredTier,
                consumptionSource: gate.consumptionSource,
                reason:
                    gate.reason ||
                    'Could not consume a tournament pass — balances may have changed. Refresh and try again.'
            };
        }

        consumeField = 'all_access_20';
        transaction = await decrementPass(uid, consumeField);
    }

    if (!transaction.committed) {
        return {
            ok: false,
            requiredTier: gate.requiredTier,
            consumptionSource: gate.consumptionSource,
            reason: 'Could not consume a tournament pass due to a concurrent update. Try again.'
        };
    }

    const consumptionSource =
        consumeField === 'standard_10' ? HOST_PLAN_TIER_IDS.STANDARD_10 : HOST_PLAN_TIER_IDS.ALL_ACCESS_20;

    return {
        ok: true,
        hostPlanTier: consumptionSource,
        requiredTier: gate.requiredTier,
        consumptionSource,
        passConsumed: consumeField
    };
}

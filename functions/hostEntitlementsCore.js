/**
 * Server-side host pass consumption (Admin SDK). Logic mirrors src/api/hostEntitlements.js.
 */

const {
    HOST_PLAN_TIER_IDS,
    canCreateTournamentWithEntitlements,
    getPassBalances,
    normalizeTournamentEntitlementConfig,
    tournamentUsesHotaMatchRegulations
} = require('./hostPlansCore');

const PASS_FIELD_BY_SOURCE = Object.freeze({
    [HOST_PLAN_TIER_IDS.STANDARD_10]: 'standard_10',
    [HOST_PLAN_TIER_IDS.ALL_ACCESS_20]: 'all_access_20'
});

const MAX_TRANSACTION_ATTEMPTS = 10;

function resolveHostPlanTier(gate, isAdmin) {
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

function passFieldToConsumeForGate(gate) {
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

function gateAfterStandardPassContention(entitlements, tournamentConfig, now = Date.now()) {
    const balances = getPassBalances(entitlements);
    if (balances.standard_10 > 0) {
        return canCreateTournamentWithEntitlements(entitlements, tournamentConfig, false, now);
    }

    if (balances.all_access_20 > 0) {
        const retry = canCreateTournamentWithEntitlements(entitlements, tournamentConfig, false, now);
        if (retry.requiredTier === HOST_PLAN_TIER_IDS.STANDARD_10) {
            return {
                allowed: true,
                requiredTier: retry.requiredTier,
                consumptionSource: HOST_PLAN_TIER_IDS.ALL_ACCESS_20
            };
        }
    }

    return canCreateTournamentWithEntitlements(entitlements, tournamentConfig, false, now);
}

async function decrementPassField(db, uid, passKey) {
    const passRef = db.ref(`users/${uid}/entitlements/passes/${passKey}`);

    for (let attempt = 0; attempt < MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
        const transaction = await passRef.transaction((current) => {
            const currentValue = Math.max(0, Number(current) || 0);
            if (currentValue <= 0) {
                return undefined;
            }
            return currentValue - 1;
        });

        if (!transaction.committed) {
            const snapshotValue = transaction.snapshot.val();
            const balance = Math.max(0, Number(snapshotValue) || 0);
            if (balance <= 0) {
                return { committed: false, reason: 'insufficient_balance', passKey, balance };
            }
            continue;
        }

        return { committed: true, passKey };
    }

    return { committed: false, reason: 'contention_exhausted' };
}

function entitlementConfigFromTournament(tournament) {
    const matcherino =
        typeof tournament?.matcherinoUrl === 'string' ? tournament.matcherinoUrl.trim() : '';
    const waitlistMode = tournament?.requireHostConfirmation === true || matcherino.length > 0;

    return normalizeTournamentEntitlementConfig({
        maxPlayers: tournament?.maxPlayers,
        type: tournament?.type,
        matcherinoUrl: matcherino,
        requireHostConfirmation: waitlistMode,
        loserBracket: tournament?.loserBracket === true,
        strictCastlePick: tournament?.strictCastlePick === true,
        minRating: tournament?.minRating ?? null,
        hotaMatchRegulations: tournamentUsesHotaMatchRegulations(tournament)
    });
}

/**
 * @param {import('firebase-admin').database.Database} db
 * @param {string} uid — Firebase Auth uid (e.g. twitch:…)
 * @param {object} tournament — tournament payload (for entitlement config)
 * @param {boolean} isAdmin
 */
async function consumeHostEntitlementsForCreate(db, uid, tournament, isAdmin = false) {
    const now = Date.now();
    const config = entitlementConfigFromTournament(tournament);

    const entitlementsSnap = await db.ref(`users/${uid}/entitlements`).once('value');
    const initialEntitlements = entitlementsSnap.val() || null;

    let gate = canCreateTournamentWithEntitlements(initialEntitlements, config, isAdmin, now);

    if (!gate.allowed) {
        return {
            ok: false,
            reason: gate.reason || 'Insufficient tournament management entitlements for this configuration.'
        };
    }

    const passField = passFieldToConsumeForGate(gate);
    const hostPlanTier = resolveHostPlanTier(gate, isAdmin);

    if (!passField) {
        return { ok: true, hostPlanTier, passConsumed: null };
    }

    let consumeField = passField;
    let transaction = await decrementPassField(db, uid, consumeField);

    if (
        !transaction.committed &&
        consumeField === 'standard_10' &&
        (transaction.reason === 'insufficient_balance' || transaction.reason === 'contention_exhausted')
    ) {
        const refreshedSnap = await db.ref(`users/${uid}/entitlements`).once('value');
        gate = gateAfterStandardPassContention(refreshedSnap.val() || null, config, now);

        if (!gate.allowed || gate.consumptionSource !== HOST_PLAN_TIER_IDS.ALL_ACCESS_20) {
            return {
                ok: false,
                reason:
                    gate.reason ||
                    'Could not consume a tournament pass — balances may have changed. Refresh and try again.'
            };
        }

        consumeField = 'all_access_20';
        transaction = await decrementPassField(db, uid, consumeField);
    }

    if (!transaction.committed) {
        return {
            ok: false,
            reason: 'Could not consume a tournament pass due to a concurrent update. Try again.'
        };
    }

    const consumptionSource =
        consumeField === 'standard_10'
            ? HOST_PLAN_TIER_IDS.STANDARD_10
            : HOST_PLAN_TIER_IDS.ALL_ACCESS_20;

    return { ok: true, hostPlanTier: consumptionSource, passConsumed: consumeField };
}

module.exports = {
    consumeHostEntitlementsForCreate,
    entitlementConfigFromTournament
};
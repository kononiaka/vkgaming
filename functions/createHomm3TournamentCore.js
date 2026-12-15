/**
 * Callable: create Heroes 3 tournament with server-side host entitlement enforcement.
 */

const functions = require('firebase-functions');
const { consumeHostEntitlementsForCreate } = require('./hostEntitlementsCore');
const {
    normalizeTournamentEntitlementConfig,
    canCreateTournamentWithEntitlements,
    tournamentUsesHotaMatchRegulations
} = require('./hostPlansCore');

const ALLOWED_PLATFORM_CUP_MODES = new Set([
    '',
    'twitch_only',
    'youtube_only',
    'twitch_vs_youtube'
]);

const FORBIDDEN_KEYS = new Set([
    'hostPlanTier',
    'hostEntitlementVerified',
    'createdByServer',
    'entitlementConsumedAt'
]);

function sanitizePlatformCupMode(raw) {
    if (raw === null || raw === undefined || raw === '') {
        return null;
    }
    const mode = String(raw).trim();
    if (!ALLOWED_PLATFORM_CUP_MODES.has(mode)) {
        return null;
    }
    return mode || null;
}

function shallowSanitizeTournament(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return null;
    }

    const copy = { ...input };
    for (const key of FORBIDDEN_KEYS) {
        delete copy[key];
    }

    copy.platformCupMode = sanitizePlatformCupMode(copy.platformCupMode);

    if (typeof copy.name !== 'string' || !copy.name.trim()) {
        return null;
    }
    if (copy.name.length > 120) {
        return null;
    }

    return copy;
}

async function isMetaAdmin(db, uid) {
    if (!uid) {
        return false;
    }
    const snap = await db.ref(`meta/admins/${uid}`).once('value');
    return snap.val() === true;
}

/**
 * @param {import('firebase-admin').database.Database} db
 * @param {object} decodedToken
 * @param {Function} resolveDbUserId
 */
function createHomm3TournamentHandlerFactory(db, resolveDbUserId) {
    return async (data, context) => {
        if (!context.auth) {
            throw new functions.https.HttpsError('unauthenticated', 'You must be logged in to create a tournament.');
        }

        const uid = context.auth.uid;
        const tournamentInput = data?.tournament;

        const tournament = shallowSanitizeTournament(tournamentInput);
        if (!tournament) {
            throw new functions.https.HttpsError('invalid-argument', 'Invalid tournament payload.');
        }

        const isAdmin = await isMetaAdmin(db, uid);
        const dbUserId = await resolveDbUserId(context.auth.token);
        let createdByNickname = null;

        if (dbUserId) {
            const nickSnap = await db.ref(`users/${dbUserId}/enteredNickname`).once('value');
            createdByNickname = nickSnap.val() || null;
        }

        if (!isAdmin && tournamentInput?.createdByUid && tournamentInput.createdByUid !== uid) {
            throw new functions.https.HttpsError('permission-denied', 'createdByUid must match your account.');
        }

        tournament.createdByUid = uid;
        tournament.createdBy = createdByNickname || tournament.createdBy || null;
        tournament.createdByServer = true;

        if (isAdmin && tournamentInput.isDemoCup === true) {
            tournament.isDemoCup = true;
        } else {
            delete tournament.isDemoCup;
        }

        const entitlementConfig = normalizeTournamentEntitlementConfig({
            maxPlayers: tournament.maxPlayers,
            type: tournament.type,
            matcherinoUrl: tournament.matcherinoUrl,
            requireHostConfirmation: tournament.requireHostConfirmation,
            loserBracket: tournament.loserBracket,
            strictCastlePick: tournament.strictCastlePick,
            minRating: tournament.minRating,
            hotaMatchRegulations: tournamentUsesHotaMatchRegulations(tournament)
        });

        const preGate = canCreateTournamentWithEntitlements(
            (await db.ref(`users/${uid}/entitlements`).once('value')).val(),
            entitlementConfig,
            isAdmin
        );

        if (!isAdmin && !preGate.allowed) {
            throw new functions.https.HttpsError(
                'failed-precondition',
                preGate.reason || 'Insufficient tournament management entitlements for this configuration.'
            );
        }

        const consumeResult = await consumeHostEntitlementsForCreate(db, uid, tournament, isAdmin);
        if (!consumeResult.ok) {
            throw new functions.https.HttpsError(
                'failed-precondition',
                consumeResult.reason || 'Could not apply tournament entitlements.'
            );
        }

        tournament.hostPlanTier = consumeResult.hostPlanTier;
        tournament.entitlementConsumedAt = new Date().toISOString();
        if (consumeResult.passConsumed) {
            tournament.hostPassConsumed = consumeResult.passConsumed;
        }

        const newRef = db.ref('tournaments/heroes3').push();
        await newRef.set(tournament);

        return { tournamentId: newRef.key, hostPlanTier: tournament.hostPlanTier };
    };
}

module.exports = {
    createHomm3TournamentHandlerFactory,
    sanitizePlatformCupMode
};
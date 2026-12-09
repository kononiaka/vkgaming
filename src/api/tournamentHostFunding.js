import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch, getFirebaseUid } from './authFetch';
import { splitHostSeedPayment } from '../utils/prizePoolData';

/** Legacy Stripe checkout URLs removed from Firebase — do not call from UI. */
const STRIPE_CHECKOUT_DISABLED =
    'On-site prize pool checkout is disabled. Fund cups on Matcherino; konoplay does not process card payments.';

export const activateFundedTournament = async (tournamentId, goalUsd, { isPublic = true } = {}) => {
    const { poolUsd, platformUsd } = splitHostSeedPayment(goalUsd);
    const fundedAt = new Date().toISOString();

    await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            communityFundingUsd: poolUsd,
            poolFunded: true,
            poolFundedAt: fundedAt,
            hostSeedPaidUsd: goalUsd,
            status: isPublic ? 'Registration Started' : 'Draft'
        })
    });

    try {
        await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/prizePoolHistory.json`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                type: 'host_seed',
                provider: 'host_balance',
                amountUsd: poolUsd,
                paidUsd: goalUsd,
                platformUsd,
                at: fundedAt
            })
        });
    } catch (historyError) {
        console.warn('Could not append prize pool history:', historyError);
    }

    return { poolUsd, platformUsd };
};

/** Opens registration without changing on-site prize pool balances (Matcherino handles funding). */
export const openTournamentRegistration = async (tournamentId, { isPublic = true } = {}) => {
    if (!tournamentId) {
        throw new Error('Missing tournament id.');
    }

    await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            status: isPublic ? 'Registration Started' : 'Draft'
        })
    });
};

/** @deprecated Konoplay no longer credits prize pools from host balance in the UI. */
export const fundTournamentFromHostBalance = async (userId, tournamentId, goalUsd, { isPublic = true } = {}) => {
    const userRes = await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`);
    const userData = await userRes.json();
    const balance = Number(userData?.hostPrizeBalanceUsd) || 0;

    if (balance < goalUsd) {
        return { ok: false, reason: 'insufficient_balance', balance };
    }

    await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            hostPrizeBalanceUsd: Math.round((balance - goalUsd) * 100) / 100
        })
    });

    const { poolUsd } = await activateFundedTournament(tournamentId, goalUsd, { isPublic });
    return { ok: true, poolUsd, paidFrom: 'balance' };
};

export const startHostSeedCheckout = async () => {
    throw new Error(STRIPE_CHECKOUT_DISABLED);
};

export const confirmHostSeedPayment = async () => {
    throw new Error(STRIPE_CHECKOUT_DISABLED);
};

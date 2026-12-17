import { FIREBASE_FUNCTIONS_BASE } from '../config/firebase';
import { getAuthToken, isLocalDevAuthToken } from './authFetch';

/**
 * Create a tournament via Cloud Function (server-side entitlement enforcement).
 * @param {object} tournament — Heroes 3 tournament payload (sans server fields)
 * @returns {Promise<{ tournamentId: string, hostPlanTier?: string }>}
 */
export async function createHomm3TournamentViaFunction(tournament) {
    const token = getAuthToken();
    if (!token || isLocalDevAuthToken(token)) {
        return null;
    }

    const res = await fetch(`${FIREBASE_FUNCTIONS_BASE}/createHomm3Tournament`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ data: { tournament } })
    });

    const payload = await res.json().catch(() => ({}));

    if (!res.ok) {
        const message = payload?.error?.message || 'Failed to create tournament.';
        throw new Error(message);
    }

    return payload.result || payload;
}

export function shouldUseServerTournamentCreate() {
    const token = getAuthToken();
    return Boolean(token) && !isLocalDevAuthToken(token);
}

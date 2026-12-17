import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch, getAuthToken, isLocalDevAuthToken } from './authFetch';
import { startLiveDrawPayload } from '../utils/liveDraw';

/** Localhost LocalAdmin session cannot authenticate to RTDB — keep draw in-memory only. */
export const isLiveDrawFirebaseSyncEnabled = () => !isLocalDevAuthToken(getAuthToken());

const localDrawStorageKey = (tournamentId) => `konoplay-local-drawState:${tournamentId}`;

export function readLocalDrawState(tournamentId) {
    if (isLiveDrawFirebaseSyncEnabled() || !tournamentId) {
        return null;
    }
    try {
        const raw = sessionStorage.getItem(localDrawStorageKey(tournamentId));
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export function persistLocalDrawState(tournamentId, drawState) {
    if (isLiveDrawFirebaseSyncEnabled() || !tournamentId || !drawState) {
        return;
    }
    try {
        sessionStorage.setItem(localDrawStorageKey(tournamentId), JSON.stringify(drawState));
    } catch {
        // sessionStorage full or disabled
    }
}

export function clearLocalDrawState(tournamentId) {
    if (!tournamentId) {
        return;
    }
    try {
        sessionStorage.removeItem(localDrawStorageKey(tournamentId));
    } catch {
        // ignore
    }
}

export async function fetchTournamentDrawState(tournamentId) {
    const res = await fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/drawState.json`);
    if (!res.ok) {
        throw new Error('Failed to load draw state');
    }
    return res.json();
}

export async function writeTournamentDrawState(tournamentId, drawState) {
    if (!isLiveDrawFirebaseSyncEnabled()) {
        persistLocalDrawState(tournamentId, drawState);
        return;
    }
    const res = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/drawState.json`, {
        method: 'PUT',
        body: JSON.stringify(drawState),
        headers: { 'Content-Type': 'application/json' }
    });
    if (!res.ok) {
        let detail = '';
        try {
            detail = await res.text();
        } catch {
            detail = '';
        }
        const hint =
            res.status === 401 || res.status === 403
                ? ' (check login, cup host permissions, and deployed RTDB rules for drawState)'
                : '';
        throw new Error(
            `Failed to update draw state (${res.status})${hint}${detail ? `: ${detail.slice(0, 160)}` : ''}`
        );
    }
}

/**
 * Read-modify-write revealedCount so rapid marble finishes do not clobber each other.
 * @param {string} tournamentId
 * @param {number} targetCount
 */
export async function syncDrawRevealedCount(tournamentId, targetCount) {
    if (!isLiveDrawFirebaseSyncEnabled()) {
        const base = readLocalDrawState(tournamentId) || {};
        const mergedCount = Math.max(targetCount, base.revealedCount || 0);
        if (!Array.isArray(base.seedOrder) || base.seedOrder.length === 0) {
            throw new Error('Local draw state missing seed order');
        }
        const next = {
            ...base,
            revealedCount: mergedCount
        };
        persistLocalDrawState(tournamentId, next);
        return next;
    }

    const remote = (await fetchTournamentDrawState(tournamentId)) || {};
    const mergedCount = Math.max(targetCount, remote.revealedCount || 0);
    if (mergedCount === (remote.revealedCount || 0) && remote.status) {
        return remote;
    }
    const next = {
        ...remote,
        revealedCount: mergedCount
    };
    await writeTournamentDrawState(tournamentId, next);
    return next;
}

export async function startLiveDraw(tournamentId, mode, participantIds) {
    const drawState = startLiveDrawPayload(mode, participantIds);
    await writeTournamentDrawState(tournamentId, drawState);
    return drawState;
}

export function resolveInitialDrawState(tournamentId, tournamentDrawState) {
    const local = readLocalDrawState(tournamentId);
    if (local?.status === 'drawing' && Array.isArray(local.seedOrder) && local.seedOrder.length > 0) {
        return local;
    }
    return tournamentDrawState || null;
}

export async function updateLiveDrawRevealedCount(tournamentId, drawState, nextCount) {
    return syncDrawRevealedCount(tournamentId, nextCount);
}

export async function completeLiveDraw(tournamentId, drawState) {
    if (!isLiveDrawFirebaseSyncEnabled()) {
        const base = readLocalDrawState(tournamentId) || drawState;
        const next = {
            ...base,
            ...drawState,
            status: 'completed',
            revealedCount: Array.isArray(base.seedOrder)
                ? base.seedOrder.length
                : drawState.revealedCount || base.revealedCount,
            completedAt: new Date().toISOString()
        };
        persistLocalDrawState(tournamentId, next);
        return next;
    }

    const remote = (await fetchTournamentDrawState(tournamentId)) || drawState;
    const next = {
        ...remote,
        ...drawState,
        status: 'completed',
        revealedCount: Array.isArray(remote.seedOrder)
            ? remote.seedOrder.length
            : drawState.revealedCount || remote.revealedCount,
        completedAt: new Date().toISOString()
    };
    await writeTournamentDrawState(tournamentId, next);
    return next;
}

export async function fetchActiveLiveDrawTournaments() {
    const res = await fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`);
    if (!res.ok) {
        return [];
    }
    const all = await res.json();
    if (!all || typeof all !== 'object') {
        return [];
    }

    return Object.entries(all)
        .filter(([, tournament]) => tournament?.drawState?.status === 'drawing')
        .map(([id, tournament]) => ({
            tournamentId: id,
            tournament,
            drawState: tournament.drawState
        }));
}

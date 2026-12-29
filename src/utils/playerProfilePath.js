import { lookForUserId } from '../api/api';
import { FIREBASE_DATABASE_URL } from '../config/firebase';

/**
 * Public profile route — prefers readable nickname in the URL.
 * @param {{ enteredNickname?: string, name?: string, id?: string }} user
 */
export const buildPlayerProfilePath = (user) => {
    const nick = String(user?.enteredNickname || user?.name || '').trim();
    if (nick) {
        return `/players/${encodeURIComponent(nick)}`;
    }
    if (user?.id) {
        return `/players/${encodeURIComponent(user.id)}`;
    }
    return '/players';
};

/**
 * Resolve Firebase user id from route param (uid or nickname).
 * @param {string} playerKey
 */
export const resolvePlayerIdFromRouteKey = async (playerKey) => {
    const raw = decodeURIComponent(String(playerKey || '').trim());
    if (!raw) {
        return null;
    }

    try {
        const direct = await fetch(`${FIREBASE_DATABASE_URL}/users/${encodeURIComponent(raw)}.json`);
        if (direct.ok) {
            const data = await direct.json();
            if (data && typeof data === 'object') {
                return raw;
            }
        }
    } catch {
        // fall through to nickname lookup
    }

    return lookForUserId(raw);
};
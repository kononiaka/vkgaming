import { FIREBASE_DATABASE_URL, FIREBASE_FUNCTIONS_BASE } from '../config/firebase';
import { extractTwitchLogin } from '../utils/twitchUtils';

/** Merge EventSub-backed RTDB rows (liveStreams) over Helix polling for tracked logins. */
async function applyLiveStreamsFromRtdb(liveSet, logins) {
    const wanted = new Set(logins.map((login) => String(login).toLowerCase()));
    if (wanted.size === 0) {
        return liveSet;
    }

    try {
        const response = await fetch(`${FIREBASE_DATABASE_URL}/liveStreams.json`);
        if (!response.ok) {
            return liveSet;
        }
        const snapshot = await response.json();
        if (!snapshot || typeof snapshot !== 'object') {
            return liveSet;
        }

        Object.entries(snapshot).forEach(([login, entry]) => {
            const key = String(login).toLowerCase();
            if (!wanted.has(key) || !entry || typeof entry.isLive !== 'boolean') {
                return;
            }
            if (entry.isLive) {
                liveSet.add(key);
            } else {
                liveSet.delete(key);
            }
        });
    } catch (error) {
        console.error('Failed to read liveStreams from RTDB:', error);
    }

    return liveSet;
}

export const fetchTwitchLiveLogins = async (logins) => {
    const unique = [...new Set(logins.map((login) => extractTwitchLogin(login)).filter(Boolean))];

    if (unique.length === 0) {
        return new Set();
    }

    try {
        const response = await fetch(`${FIREBASE_FUNCTIONS_BASE}/twitchStreamStatus`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: { logins: unique } })
        });

        if (!response.ok) {
            return new Set();
        }

        const payload = await response.json();
        const liveLogins = payload?.result?.liveLogins || payload?.liveLogins || [];
        const liveSet = new Set(liveLogins.map((login) => String(login).toLowerCase()));
        return applyLiveStreamsFromRtdb(liveSet, unique);
    } catch (error) {
        console.error('Failed to fetch Twitch live status:', error);
        return new Set();
    }
};

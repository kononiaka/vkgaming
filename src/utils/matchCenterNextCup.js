import { isPublicTournament } from './tournamentVisibility';
import { isDemoTournament } from './tournamentDemo';

const REGISTRATION_STATUSES = new Set(['Registration Started', 'Registration']);

const parseStartMs = (tournament) => {
    const raw = tournament?.date;
    if (!raw) {
        return Number.MAX_SAFE_INTEGER;
    }
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
};

/**
 * Next public cup open for registration (for Match Center empty-live CTA).
 */
export const pickNextRegistrationCup = (tournamentsById, { includeDemo = false } = {}) => {
    if (!tournamentsById || typeof tournamentsById !== 'object') {
        return null;
    }

    const candidates = Object.entries(tournamentsById)
        .filter(([id, tournament]) => {
            if (!tournament || !isPublicTournament(tournament)) {
                return false;
            }
            if (!REGISTRATION_STATUSES.has(tournament.status)) {
                return false;
            }
            if (!includeDemo && isDemoTournament(tournament, id)) {
                return false;
            }
            return true;
        })
        .map(([id, tournament]) => ({ id, tournament, startMs: parseStartMs(tournament) }))
        .sort((a, b) => a.startMs - b.startMs);

    return candidates[0] || null;
};
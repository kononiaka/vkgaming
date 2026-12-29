import { isPublicTournament } from './tournamentVisibility';
import { isDemoTournament } from './tournamentDemo';

const HOME_CUP_STATUSES = new Set([
    'Registration',
    'Registration Started',
    'Registration finished!',
    'Started!'
]);

const statusRank = (status) => {
    if (status === 'Started!') {
        return 0;
    }
    if (status === 'Registration finished!') {
        return 1;
    }
    return 2;
};

const parseStartMs = (tournament) => {
    const raw = tournament?.date;
    if (!raw) {
        return Number.MAX_SAFE_INTEGER;
    }
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
};

/**
 * Public cups in registration or live play for the home hub list.
 */
export const pickHomeOpenCups = (tournamentsById, { includeDemo = false, limit = 6 } = {}) => {
    if (!tournamentsById || typeof tournamentsById !== 'object') {
        return [];
    }

    return Object.entries(tournamentsById)
        .filter(([id, tournament]) => {
            if (!tournament || !isPublicTournament(tournament)) {
                return false;
            }
            if (!HOME_CUP_STATUSES.has(tournament.status)) {
                return false;
            }
            if (!includeDemo && isDemoTournament(tournament, id)) {
                return false;
            }
            return true;
        })
        .map(([id, tournament]) => ({ id, tournament }))
        .sort((a, b) => {
            const rankDiff = statusRank(a.tournament.status) - statusRank(b.tournament.status);
            if (rankDiff !== 0) {
                return rankDiff;
            }
            return parseStartMs(a.tournament) - parseStartMs(b.tournament);
        })
        .slice(0, limit);
};
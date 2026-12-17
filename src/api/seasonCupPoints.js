import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch } from './authFetch';
import {
    aggregateSeasonStandingsFromTournaments,
    buildTournamentSeasonPointsSnapshot,
    isTournamentFinishedStatus
} from '../utils/seasonCupPoints';
import { DEMO_VIEW_MODES, readStoredDemoViewMode } from '../utils/tournamentDemo';

const tournamentSeasonPointsUrl = (tournamentId) =>
    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${encodeURIComponent(tournamentId)}/seasonPointsAwarded.json`;

const seasonStandingsUrl = (seasonId) =>
    `${FIREBASE_DATABASE_URL}/seasonStandings/heroes3/${encodeURIComponent(seasonId)}.json`;

const listHeroes3Tournaments = async () => {
    const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`);
    if (!response.ok) {
        throw new Error('Failed to load tournaments for season standings.');
    }
    const data = await response.json();
    if (!data || typeof data !== 'object') {
        return [];
    }
    return Object.entries(data).map(([id, tournament]) => ({ id, ...(tournament || {}) }));
};

export const fetchSeasonCupStandings = async (seasonId) => {
    if (!seasonId) {
        return [];
    }
    const response = await authFetch(seasonStandingsUrl(seasonId));
    if (!response.ok) {
        throw new Error('Failed to load season cup standings.');
    }
    const data = await response.json();
    if (!data || typeof data !== 'object') {
        return [];
    }
    return Object.values(data).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
};

export const rebuildSeasonCupStandings = async (seasonId, options = {}) => {
    const normalizedSeasonId = String(seasonId || '').trim();
    if (!normalizedSeasonId) {
        return { skipped: true, reason: 'no-season' };
    }

    const includeDemo = options.includeDemo === true || readStoredDemoViewMode() === DEMO_VIEW_MODES.DEMO;

    const tournaments = await listHeroes3Tournaments();
    const seasonTournaments = tournaments.filter(
        (tournament) => tournament.seasonId === normalizedSeasonId && isTournamentFinishedStatus(tournament.status)
    );

    const standings = aggregateSeasonStandingsFromTournaments(seasonTournaments, { includeDemo });

    const writeStandings = await authFetch(seasonStandingsUrl(normalizedSeasonId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(standings)
    });
    if (!writeStandings.ok) {
        throw new Error('Failed to save season cup standings.');
    }

    for (const tournament of seasonTournaments) {
        const snapshot = buildTournamentSeasonPointsSnapshot(tournament, { includeDemo });
        await authFetch(tournamentSeasonPointsUrl(tournament.id), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(snapshot)
        });
    }

    return { ok: true, seasonId: normalizedSeasonId, playerCount: Object.keys(standings).length };
};

export const refreshSeasonCupPointsAfterTournamentFinish = async (tournamentId) => {
    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${encodeURIComponent(tournamentId)}.json`
    );
    if (!response.ok) {
        throw new Error('Failed to load tournament for season points.');
    }
    const tournament = await response.json();
    if (!tournament?.seasonId) {
        return { skipped: true, reason: 'no-season' };
    }
    return rebuildSeasonCupStandings(tournament.seasonId);
};

export const updateTournamentSeasonPointsSettings = async (tournamentId, settings) => {
    const payload = {};
    if (settings.awardsSeasonPoints !== undefined) {
        payload.awardsSeasonPoints = settings.awardsSeasonPoints === true;
    }
    if (settings.seasonPointsPreset !== undefined) {
        payload.seasonPointsPreset = settings.seasonPointsPreset;
    }
    if (settings.seasonId !== undefined) {
        payload.seasonId = settings.seasonId || null;
    }

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${encodeURIComponent(tournamentId)}.json`,
        {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }
    );

    if (!response.ok) {
        throw new Error('Failed to update season points settings.');
    }

    if (payload.seasonId !== undefined || payload.awardsSeasonPoints !== undefined) {
        try {
            await refreshSeasonCupPointsAfterTournamentFinish(tournamentId);
        } catch (error) {
            console.warn('Season standings refresh after settings change failed:', error);
        }
    }

    return payload;
};

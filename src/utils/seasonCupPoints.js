import { isDemoCup, isDemoPlayerName, isKnownDemoTournamentName } from './tournamentDemo';

export const SEASON_POINTS_PRESETS = Object.freeze({
    FAST_CUP_STANDARD: 'fast_cup_standard',
    MAJOR_CUP: 'major_cup'
});

const PRESET_MULTIPLIER = Object.freeze({
    [SEASON_POINTS_PRESETS.FAST_CUP_STANDARD]: 1,
    [SEASON_POINTS_PRESETS.MAJOR_CUP]: 2
});

const BASE_POINTS_BY_RANK = Object.freeze({
    1: 100,
    2: 70,
    3: 45,
    4: 45,
    5: 25,
    6: 25,
    7: 25,
    8: 25
});

export const SEASON_FINALS_QUALIFY_COUNT = 8;

export const normalizeSeasonPointsPreset = (raw) => {
    const value = String(raw || '')
        .trim()
        .toLowerCase();
    if (value === SEASON_POINTS_PRESETS.MAJOR_CUP) {
        return SEASON_POINTS_PRESETS.MAJOR_CUP;
    }
    return SEASON_POINTS_PRESETS.FAST_CUP_STANDARD;
};

export const isTournamentFinishedStatus = (status) => String(status || '').includes('Finished');

export const isPlaceholderBracketName = (name) => {
    const value = String(name || '').trim();
    return !value || value === 'TBD' || value === 'BYE' || value === 'null';
};

const getWinnerPodiumName = (winners, ...keys) => {
    if (!winners || typeof winners !== 'object') {
        return null;
    }
    for (const key of keys) {
        const candidate = winners[key];
        if (!isPlaceholderBracketName(candidate)) {
            return String(candidate).trim();
        }
    }
    return null;
};

export const pointsForPlacementRank = (rank, preset = SEASON_POINTS_PRESETS.FAST_CUP_STANDARD) => {
    const placement = Number(rank);
    if (!Number.isFinite(placement) || placement < 1) {
        return 0;
    }
    const capped = placement > 8 ? 0 : placement;
    const base = BASE_POINTS_BY_RANK[capped] || 0;
    const multiplier = PRESET_MULTIPLIER[normalizeSeasonPointsPreset(preset)] || 1;
    return base * multiplier;
};

export const tournamentMayAwardSeasonPoints = (tournament, { includeDemo = false } = {}) => {
    if (!tournament || tournament.awardsSeasonPoints === false) {
        return false;
    }
    if (!tournament.seasonId) {
        return false;
    }
    if (!includeDemo && isDemoCup(tournament)) {
        return false;
    }
    if (!includeDemo && isKnownDemoTournamentName(tournament.name)) {
        return false;
    }
    if (!isTournamentFinishedStatus(tournament.status)) {
        return false;
    }
    return true;
};

export const isPlayerEligibleForSeasonPoints = (playerName, tournament, { includeDemo = false } = {}) => {
    const name = String(playerName || '').trim();
    if (isPlaceholderBracketName(name)) {
        return false;
    }
    if (!includeDemo && isDemoPlayerName(name)) {
        return false;
    }
    if (!includeDemo && isDemoCup(tournament)) {
        return false;
    }
    return true;
};

const flattenPlayoffPairs = (playoffPairs) => {
    if (!Array.isArray(playoffPairs)) {
        return [];
    }
    return playoffPairs.flat().filter(Boolean);
};

const findCompletedPair = (playoffPairs, stageName) => {
    const pairs = flattenPlayoffPairs(playoffPairs);
    return (
        pairs.find(
            (pair) =>
                pair?.stage === stageName &&
                pair?.winner &&
                pair.winner !== 'draw' &&
                !isPlaceholderBracketName(pair.team1) &&
                !isPlaceholderBracketName(pair.team2)
        ) || null
    );
};

const loserOfPair = (pair, winner) => {
    if (!pair) {
        return null;
    }
    const w = winner || pair.winner;
    if (!w || w === 'draw') {
        return null;
    }
    if (pair.team1 === w) {
        return pair.team2;
    }
    if (pair.team2 === w) {
        return pair.team1;
    }
    return null;
};

const collectStageLosers = (playoffPairs, stageName) => {
    const pairs = flattenPlayoffPairs(playoffPairs).filter(
        (pair) =>
            pair?.stage === stageName &&
            pair?.winner &&
            pair.winner !== 'draw' &&
            !isPlaceholderBracketName(pair.team1) &&
            !isPlaceholderBracketName(pair.team2)
    );

    return pairs.map((pair) => loserOfPair(pair)).filter((name) => !isPlaceholderBracketName(name));
};

const pushPlacement = (list, name, rank) => {
    const trimmed = String(name || '').trim();
    if (isPlaceholderBracketName(trimmed)) {
        return;
    }
    if (list.some((entry) => entry.name.toLowerCase() === trimmed.toLowerCase())) {
        return;
    }
    list.push({ name: trimmed, rank });
};

/**
 * Derive numeric placements (1–8 earn cup points) from a kick-off bracket.
 */
export const deriveKnockoutPlacements = ({
    winners,
    playoffPairs,
    loserBracket = false,
    thirdPlaceFromPairs = null
} = {}) => {
    const placements = [];
    const hasLoserBracket = Boolean(loserBracket);

    const first = getWinnerPodiumName(winners, '1st place', '1st Place');
    const second = getWinnerPodiumName(winners, '2nd place', '2nd Place');
    let third = getWinnerPodiumName(winners, '3rd place', '3rd Place');

    if (first) {
        pushPlacement(placements, first, 1);
    }
    if (second) {
        pushPlacement(placements, second, 2);
    }

    if (!third && typeof thirdPlaceFromPairs === 'function') {
        third = thirdPlaceFromPairs(playoffPairs, { hasLoserBracket });
    }

    if (hasLoserBracket) {
        const lbFinal = findCompletedPair(playoffPairs, 'LB Final');
        if (lbFinal) {
            const thirdPlace = loserOfPair(lbFinal);
            const fourthCandidate = findCompletedPair(playoffPairs, 'WB Final');
            const fourth = loserOfPair(fourthCandidate);
            if (third || thirdPlace) {
                pushPlacement(placements, third || thirdPlace, 3);
            }
            if (fourth) {
                pushPlacement(placements, fourth, 4);
            }
        }
    } else {
        const thirdPlaceMatch = findCompletedPair(playoffPairs, 'Third Place');
        if (thirdPlaceMatch) {
            const thirdWinner = thirdPlaceMatch.winner;
            const fourth = loserOfPair(thirdPlaceMatch);
            pushPlacement(placements, third || thirdWinner, 3);
            if (fourth) {
                pushPlacement(placements, fourth, 4);
            }
        } else if (third) {
            pushPlacement(placements, third, 3);
            const semiLosers = collectStageLosers(playoffPairs, 'Semi-final');
            if (semiLosers.length === 2) {
                pushPlacement(placements, semiLosers[0], 4);
                pushPlacement(placements, semiLosers[1], 5);
            } else if (semiLosers.length === 1) {
                pushPlacement(placements, semiLosers[0], 4);
            }
        }
    }

    const quarterLosers = collectStageLosers(playoffPairs, 'Quarter-final');
    quarterLosers.forEach((name, index) => {
        const rank = 5 + index;
        if (rank <= 8) {
            pushPlacement(placements, name, rank);
        }
    });

    if (quarterLosers.length === 0) {
        const semiLosers = collectStageLosers(playoffPairs, 'Semi-final').filter(
            (name) => !placements.some((p) => p.name.toLowerCase() === name.toLowerCase())
        );
        semiLosers.forEach((name, index) => {
            const rank = 5 + index;
            if (rank <= 8) {
                pushPlacement(placements, name, rank);
            }
        });
    }

    return placements.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
};

export const deriveLeaguePlacements = (orderedNames = []) =>
    orderedNames
        .map((name) => String(name || '').trim())
        .filter((name) => !isPlaceholderBracketName(name))
        .map((name, index) => ({ name, rank: index + 1 }));

export const derivePlacementsForTournament = (tournament) => {
    if (!tournament) {
        return [];
    }

    const type = String(tournament.type || 'kick-off');
    const playoffPairs = tournament?.bracket?.playoffPairs;

    if (type === 'league' || type === 'swiss' || type === 'cs-swiss') {
        const fromWinners = [
            getWinnerPodiumName(tournament.winners, '1st place', '1st Place'),
            getWinnerPodiumName(tournament.winners, '2nd place', '2nd Place'),
            getWinnerPodiumName(tournament.winners, '3rd place', '3rd Place')
        ].filter(Boolean);
        if (fromWinners.length) {
            return deriveLeaguePlacements(fromWinners);
        }
        return [];
    }

    return deriveKnockoutPlacements({
        winners: tournament.winners,
        playoffPairs,
        loserBracket: tournament.loserBracket
    });
};

export const buildSeasonPointsAwardList = (tournament, options = {}) => {
    const includeDemo = options.includeDemo === true;
    if (!tournamentMayAwardSeasonPoints(tournament, { includeDemo })) {
        return [];
    }

    const preset = normalizeSeasonPointsPreset(tournament.seasonPointsPreset);
    const placements = derivePlacementsForTournament(tournament);

    return placements
        .filter((entry) => isPlayerEligibleForSeasonPoints(entry.name, tournament, { includeDemo }))
        .map((entry) => ({
            nickname: entry.name,
            entryKey: entry.name.trim().toLowerCase(),
            rank: entry.rank,
            points: pointsForPlacementRank(entry.rank, preset)
        }))
        .filter((entry) => entry.points > 0);
};

export const buildTournamentSeasonPointsSnapshot = (tournament, options = {}) => {
    const tournamentId = tournament?.id || tournament?.tournamentId || null;
    const players = buildSeasonPointsAwardList(tournament, options);
    const seasonId = tournament?.seasonId || null;

    return {
        tournamentId,
        seasonId,
        preset: normalizeSeasonPointsPreset(tournament?.seasonPointsPreset),
        computedAt: options.now || new Date().toISOString(),
        players
    };
};

const medalKeyForRank = (rank) => {
    if (rank === 1) {
        return 'gold';
    }
    if (rank === 2) {
        return 'silver';
    }
    if (rank === 3) {
        return 'bronze';
    }
    return null;
};

export const aggregateSeasonStandingsFromTournaments = (tournaments = [], options = {}) => {
    const includeDemo = options.includeDemo === true;
    const aggregated = new Map();

    (tournaments || []).forEach((tournament) => {
        const snapshot = buildTournamentSeasonPointsSnapshot(tournament, { includeDemo });
        if (!snapshot.seasonId || !snapshot.players.length) {
            return;
        }

        snapshot.players.forEach((award) => {
            const existing = aggregated.get(award.entryKey) || {
                entryKey: award.entryKey,
                nickname: award.nickname,
                totalPoints: 0,
                cupsPlayed: 0,
                bestFinish: null,
                titles: 0,
                medals: { gold: 0, silver: 0, bronze: 0 }
            };

            existing.nickname = award.nickname;
            existing.totalPoints += award.points;
            existing.cupsPlayed += 1;
            existing.bestFinish = existing.bestFinish == null ? award.rank : Math.min(existing.bestFinish, award.rank);
            if (award.rank === 1) {
                existing.titles += 1;
            }
            const medalKey = medalKeyForRank(award.rank);
            if (medalKey) {
                existing.medals[medalKey] += 1;
            }

            aggregated.set(award.entryKey, existing);
        });
    });

    const sorted = [...aggregated.values()].sort(
        (a, b) =>
            b.totalPoints - a.totalPoints ||
            (a.bestFinish ?? 99) - (b.bestFinish ?? 99) ||
            a.nickname.localeCompare(b.nickname)
    );

    const payload = {};
    sorted.forEach((row, index) => {
        payload[row.entryKey] = {
            ...row,
            rank: index + 1
        };
    });

    return payload;
};

export const parseSeasonStandingsList = (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return [];
    }

    return Object.values(data)
        .filter((row) => row && typeof row === 'object')
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
};

/** Idempotent: rebuilding standings from the same tournament set yields the same totals. */
export const recomputeSeasonStandings = (tournaments, options) =>
    aggregateSeasonStandingsFromTournaments(tournaments, options);

import { getConfirmedBracketParticipantsObject } from './tournamentParticipantStatus';
import { isChampionsLeagueType } from '../components/tournaments/homm3/championsLeagueUtils';
import { simulateMarbleRaceFinishOrder } from './marbleRaceSim';
import { generateDrawSeed, seededShuffle } from './seededRandom';

export const DRAW_MODES = {
    MANUAL: 'manual',
    WHEEL: 'wheel',
    MARBLES: 'marbles'
};

/**
 * @param {object} tournament
 * @returns {'wheel'|'marbles'|null}
 */
export function resolveDrawMode(tournament) {
    if (!tournament || typeof tournament !== 'object') {
        return null;
    }

    const type = tournament.type;
    const kickoffLike = type === 'kick-off' || isChampionsLeagueType(type);
    if (!kickoffLike) {
        return null;
    }

    if (tournament.drawMode === DRAW_MODES.WHEEL || tournament.drawMode === DRAW_MODES.MARBLES) {
        if (isChampionsLeagueType(type) && tournament.drawMode === DRAW_MODES.MARBLES) {
            return DRAW_MODES.WHEEL;
        }
        return tournament.drawMode;
    }

    if (tournament.randomBracket) {
        return DRAW_MODES.WHEEL;
    }

    return null;
}

export const usesLiveDraw = (tournament) => resolveDrawMode(tournament) !== null;

export const isMarbleDraw = (tournament) => resolveDrawMode(tournament) === DRAW_MODES.MARBLES;

/**
 * Stable participant roster ids for deterministic draws.
 * @param {Record<string, object>} playersObj
 * @returns {{ id: string, name: string, player: object }[]}
 */
/** Stable roster id list for draw effects — immune to new `players` object references from polling. */
export function liveDrawRosterKey(playersObj) {
    const confirmed = getConfirmedBracketParticipantsObject(playersObj);
    return Object.keys(confirmed)
        .sort((a, b) => a.localeCompare(b))
        .join('\0');
}

export function getLiveDrawParticipants(playersObj) {
    const confirmed = getConfirmedBracketParticipantsObject(playersObj);
    return Object.entries(confirmed)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, player]) => ({
            id,
            name: player.name,
            player
        }));
}

/**
 * @param {'wheel'|'marbles'} mode
 * @param {number} seed
 * @param {string[]} participantIds
 */
export function computeDrawSeedOrder(mode, seed, participantIds) {
    if (!participantIds.length) {
        return [];
    }
    if (mode === DRAW_MODES.MARBLES) {
        return simulateMarbleRaceFinishOrder(seed, participantIds);
    }
    return seededShuffle(participantIds, seed);
}

export function createIdleDrawState(mode) {
    return {
        status: 'idle',
        mode,
        seed: null,
        seedOrder: [],
        revealedCount: 0
    };
}

/**
 * Kick-off bracket slot fill order (same as legacy spinning wheel).
 * @param {string[][]} pairs
 * @param {number} slotIndex
 * @param {string} playerName
 */
export function buildKickoffPairPlacement(pairs, slotIndex, playerName) {
    const updatedPairs = pairs.map((pair) => [...pair]);
    const totalPairs = updatedPairs.length;

    if (slotIndex < totalPairs) {
        if (updatedPairs[slotIndex][0] === 'TBD') {
            updatedPairs[slotIndex][0] = playerName;
        }
        return updatedPairs;
    }

    const opponentIndex = slotIndex - totalPairs;
    if (opponentIndex >= 0 && opponentIndex < updatedPairs.length) {
        if (updatedPairs[opponentIndex][1] === 'TBD') {
            updatedPairs[opponentIndex][1] = playerName;
        }
    }

    return updatedPairs;
}

/**
 * @param {string[][]} templatePairs TBD shell from tournament bracket
 * @param {string[]} seedOrder participant ids
 * @param {Record<string, { name: string }>} playersById
 */
export function buildKickoffPairsFromSeedOrder(templatePairs, seedOrder, playersById) {
    let pairs = templatePairs.map((pair) => [...pair]);
    seedOrder.forEach((participantId, slotIndex) => {
        const name = playersById[participantId]?.name;
        if (!name) {
            return;
        }
        pairs = buildKickoffPairPlacement(pairs, slotIndex, name);
    });
    return pairs;
}

/**
 * @param {string[]} seedOrder
 * @param {number} revealedCount
 */
export function pairsFromPartialReveal(templatePairs, seedOrder, playersById, revealedCount) {
    const slice = seedOrder.slice(0, revealedCount);
    return buildKickoffPairsFromSeedOrder(templatePairs, slice, playersById);
}

export function namesFromSeedOrder(seedOrder, playersById) {
    return seedOrder.map((id) => playersById[id]?.name).filter(Boolean);
}

export function startLiveDrawPayload(mode, participantIds, existingSeed) {
    const seed = generateDrawSeed(existingSeed);
    const seedOrder = computeDrawSeedOrder(mode, seed, participantIds);
    return {
        status: 'drawing',
        mode,
        seed,
        seedOrder,
        revealedCount: 0,
        startedAt: new Date().toISOString()
    };
}

/**
 * @param {number} playerCount
 * @param {number} pairCount
 */
export function validateKickoffSeedOrder(seedOrder, playerCount, pairCount) {
    if (seedOrder.length !== playerCount) {
        return false;
    }
    const unique = new Set(seedOrder);
    if (unique.size !== playerCount) {
        return false;
    }
    if (pairCount > 0 && playerCount !== pairCount * 2) {
        return false;
    }
    return true;
}

import { isGameSessionActive } from '../../../utils/matchCenterData';
import { getGamesPerMatch, normalizeGameType } from './swissUtils';

export const getMatchFormatLabel = (type) => {
    const normalized = normalizeGameType(type);
    if (normalized === 'bo-5') {
        return 'BO5';
    }
    if (normalized === 'bo-3') {
        return 'BO3';
    }
    if (normalized === 'bo-2') {
        return 'BO2';
    }
    return 'BO1';
};

/** Hide a series game slot that isn't needed yet, or whose previous game isn't finished. */
/** Series index to scroll to when opening the report modal (live map or next to report). */
export const getReportModalAnchorGameIndex = (pair) => {
    if (!pair) {
        return null;
    }

    const bestOf = getGamesPerMatch(normalizeGameType(pair.type));
    if (bestOf <= 1) {
        return null;
    }

    const games = pair.games || [];
    const activeIdx = games.findIndex(isGameSessionActive);
    if (activeIdx >= 0) {
        return activeIdx;
    }

    const firstOpenIdx = games.findIndex((game) => !game?.gameWinner && !game?.castleWinner);
    if (firstOpenIdx >= 0) {
        return firstOpenIdx;
    }

    const score1 = Number(pair.score1) || 0;
    const score2 = Number(pair.score2) || 0;
    const mapsPlayed = score1 + score2;
    if (mapsPlayed > 0) {
        return Math.min(mapsPlayed, bestOf - 1);
    }

    return 0;
};

export const isSeriesGameHidden = (game, idx, score1, score2, requiredWins, gameResults = []) => {
    if (idx > 0) {
        const previous = gameResults[idx - 1];
        if (!previous?.winner) {
            return true;
        }
    }

    return (
        (!game.castle1 && !game.castle2 && !game.winner && Math.max(score1, score2) >= requiredWins) ||
        idx >= Math.min(score1, score2) + requiredWins
    );
};

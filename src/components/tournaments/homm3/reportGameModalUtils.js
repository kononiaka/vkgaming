import { normalizeGameType } from './swissUtils';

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

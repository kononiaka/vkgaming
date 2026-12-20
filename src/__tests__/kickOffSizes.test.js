import {
    isKickOffCreateSize,
    isKickOffSize,
    KICK_OFF_SIZES,
    LEGACY_KICK_OFF_PLAYER_COUNT
} from '../components/tournaments/tournament_api';

describe('kick-off player counts', () => {
    test('new cups start at 4 players (3 excluded from create list)', () => {
        expect(KICK_OFF_SIZES).toEqual([4, 8, 16, 32, 64]);
        expect(KICK_OFF_SIZES).not.toContain(3);
        expect(isKickOffCreateSize(4)).toBe(true);
        expect(isKickOffCreateSize(3)).toBe(false);
    });

    test('legacy 3-player kick-off cups still validate for brackets', () => {
        expect(LEGACY_KICK_OFF_PLAYER_COUNT).toBe(3);
        expect(isKickOffSize(3)).toBe(true);
        expect(isKickOffSize(8)).toBe(true);
        expect(isKickOffSize(5)).toBe(false);
    });
});

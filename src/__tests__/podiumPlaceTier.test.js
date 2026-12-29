import { getPodiumTierFromPlace, getPodiumTierFromRank } from '../utils/podiumPlaceTier';

describe('podiumPlaceTier', () => {
    test('maps winner slots to cup tiers', () => {
        expect(getPodiumTierFromPlace('1st place')).toBe('gold');
        expect(getPodiumTierFromPlace('2nd Place')).toBe('silver');
        expect(getPodiumTierFromPlace('3rd place')).toBe('bronze');
        expect(getPodiumTierFromPlace('4th place')).toBe(null);
    });

    test('maps numeric ranks to cup tiers', () => {
        expect(getPodiumTierFromRank(1)).toBe('gold');
        expect(getPodiumTierFromRank(2)).toBe('silver');
        expect(getPodiumTierFromRank(3)).toBe('bronze');
        expect(getPodiumTierFromRank(4)).toBe(null);
    });
});
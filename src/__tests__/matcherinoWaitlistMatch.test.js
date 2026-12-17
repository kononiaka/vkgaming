import { findMatcherinoContributionForPlayer } from '../utils/matcherino';

describe('findMatcherinoContributionForPlayer', () => {
    const supporters = [
        { nickname: 'HeroPlayer', amountUsd: 15, message: 'good luck' },
        { nickname: 'Other', amountUsd: 5, message: 'HeroPlayer rules' },
        { nickname: 'BigSpender', amountUsd: 10, message: '' }
    ];

    test('matches nickname substring case-insensitively at $10+', () => {
        expect(findMatcherinoContributionForPlayer('heroplayer', supporters)?.nickname).toBe('HeroPlayer');
    });

    test('matches message substring when nickname differs', () => {
        const rows = [
            { nickname: 'Anon', amountUsd: 3, message: 'no match' },
            { nickname: 'Patron', amountUsd: 12, message: 'please slot LobbyNick42' }
        ];
        expect(findMatcherinoContributionForPlayer('LobbyNick42', rows)?.nickname).toBe('Patron');
    });

    test('ignores contributions below minimum', () => {
        expect(findMatcherinoContributionForPlayer('rules', supporters)).toBeNull();
    });

    test('returns null when no match', () => {
        expect(findMatcherinoContributionForPlayer('Nobody', supporters)).toBeNull();
    });
});

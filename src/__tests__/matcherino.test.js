import { buildPrizePoolEntry, enrichPrizePoolEntriesWithMatcherino } from '../utils/prizePoolData';
import {
    clearMatcherinoBountyCache,
    extractMatcherinoBountyId,
    getTournamentMatcherinoUrl,
    mapMatcherinoTransactionsToSupporters,
    matcherinoCentsToUsd,
    normalizeMatcherinoUrl,
    parseMatcherinoBountyPayload,
    validateMatcherinoPrizePoolSeed
} from '../utils/matcherino';

describe('matcherino', () => {
    beforeEach(() => {
        clearMatcherinoBountyCache();
    });

    test('normalizes valid matcherino tournament URLs', () => {
        expect(normalizeMatcherinoUrl('https://matcherino.com/t/tournament/12345')).toBe(
            'https://matcherino.com/t/tournament/12345'
        );
        expect(normalizeMatcherinoUrl('matcherino.com/t/tournament/99')).toBe('https://matcherino.com/t/tournament/99');
        expect(normalizeMatcherinoUrl('')).toBeNull();
        expect(normalizeMatcherinoUrl('https://example.com/cup')).toBeNull();
    });

    test('extracts bounty ids from matcherino URLs', () => {
        expect(extractMatcherinoBountyId('https://matcherino.com/t/tournament/12345')).toBe('12345');
        expect(extractMatcherinoBountyId('https://matcherino.com/bounty/99')).toBe('99');
        expect(extractMatcherinoBountyId('https://matcherino.com/marketplace/reward/1?sourceId=42')).toBe('42');
        expect(extractMatcherinoBountyId('155738')).toBe('155738');
        expect(extractMatcherinoBountyId('https://example.com/x')).toBeNull();
    });

    test('converts matcherino cents to USD', () => {
        expect(matcherinoCentsToUsd(16477)).toBe(164.77);
        expect(matcherinoCentsToUsd(1000)).toBe(10);
    });

    test('maps public supporter fields from matcherino transactions', () => {
        const supporters = mapMatcherinoTransactionsToSupporters([
            {
                id: 1,
                displayName: 'Alice',
                amount: 500,
                comment: 'gl hf',
                createdAt: '2026-01-01T12:00:00.000Z'
            },
            { id: 2, userName: 'bob', amount: 0, comment: '' }
        ]);

        expect(supporters).toHaveLength(1);
        expect(supporters[0]).toMatchObject({
            nickname: 'Alice',
            amountUsd: 5,
            message: 'gl hf'
        });
    });

    test('parses matcherino bounty payload balance and supporters', () => {
        const parsed = parseMatcherinoBountyPayload({
            status: 200,
            body: {
                id: 99,
                balance: 2500,
                transactions: [{ id: 7, displayName: 'Patron', amount: 1000, comment: '' }]
            }
        });

        expect(parsed.ok).toBe(true);
        expect(parsed.balanceUsd).toBe(25);
        expect(parsed.supporters[0].amountUsd).toBe(10);
    });

    test('validateMatcherinoPrizePoolSeed blocks under $10 and skips when API fails', async () => {
        const below = await validateMatcherinoPrizePoolSeed('https://matcherino.com/t/tournament/1', {
            fetchFn: async () => ({
                ok: true,
                json: async () => ({
                    body: { id: 1, balance: 500, transactions: [] }
                })
            })
        });
        expect(below.status).toBe('below_minimum');
        expect(below.balanceUsd).toBe(5);

        const ok = await validateMatcherinoPrizePoolSeed('https://matcherino.com/t/tournament/2', {
            fetchFn: async () => ({
                ok: true,
                json: async () => ({
                    body: { id: 2, balance: 1500, transactions: [] }
                })
            })
        });
        expect(ok.status).toBe('ok');

        const skipped = await validateMatcherinoPrizePoolSeed('https://matcherino.com/t/tournament/3', {
            fetchFn: async () => {
                throw new Error('blocked');
            }
        });
        expect(skipped.status).toBe('skipped');
    });

    test('enrichPrizePoolEntriesWithMatcherino updates collected and supporters', async () => {
        const tournament = {
            name: 'Cup',
            status: 'Registration',
            isPublic: true,
            fundingGoalUsd: 100,
            matcherinoUrl: 'https://matcherino.com/t/tournament/55'
        };
        const base = buildPrizePoolEntry(tournament, 'cup1');

        const enriched = await enrichPrizePoolEntriesWithMatcherino([base], { cup1: tournament }, {
            fetchFn: async () => ({
                ok: true,
                json: async () => ({
                    body: {
                        id: 55,
                        balance: 5000,
                        transactions: [
                            {
                                id: 11,
                                displayName: 'Donor',
                                amount: 2500,
                                comment: 'for the cup',
                                createdAt: '2026-02-01T10:00:00.000Z'
                            }
                        ]
                    }
                })
            })
        });

        expect(enriched[0].collected).toBe(50);
        expect(enriched[0].prizePoolSource).toBe('matcherino');
        expect(enriched[0].recentFunding[0]).toMatchObject({
            detail: 'Donor',
            message: 'for the cup'
        });
    });

    test('buildPrizePoolEntry exposes matcherinoUrl when set on tournament', () => {
        const entry = buildPrizePoolEntry(
            {
                name: 'Cup',
                status: 'Started!',
                isPublic: true,
                communityFundingUsd: 10,
                matcherinoUrl: 'https://matcherino.com/t/tournament/1'
            },
            'cup1'
        );
        expect(getTournamentMatcherinoUrl({ matcherinoUrl: entry.matcherinoUrl })).toBe(
            'https://matcherino.com/t/tournament/1'
        );
    });
});
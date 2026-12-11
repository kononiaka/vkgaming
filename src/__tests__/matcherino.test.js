import {
    MATCHERINO_BOUNTY_API,
    MATCHERINO_BOUNTY_FIND_URL_API,
    clearMatcherinoBountyCache,
    extractMatcherinoBountyId,
    fetchMatcherinoBountyById,
    fetchMatcherinoBountyByUrl,
    fetchMatcherinoEventDetailsByUrl,
    formatMatcherinoUsd,
    normalizeMatcherinoUrl,
    parseMatcherinoBountyPayload,
    resolveMatcherinoApiUrl,
    sanitizeMatcherinoPlainText,
    shouldUseMatcherinoDevProxy
} from '../utils/matcherino';

describe('matcherino URL parsing', () => {
    test('extracts bounty id from tournaments path and strips admin suffix in normalize', () => {
        expect(
            extractMatcherinoBountyId('https://matcherino.com/tournaments/229341/admin/general')
        ).toBe('229341');
        expect(normalizeMatcherinoUrl('https://matcherino.com/tournaments/229341/admin/general')).toBe(
            'https://matcherino.com/tournaments/229341'
        );
    });

    test('extracts bounty id from /t/slug/id links', () => {
        expect(extractMatcherinoBountyId('https://matcherino.com/t/spring-cup/12345')).toBe('12345');
    });

    test('rejects non-matcherino hosts', () => {
        expect(normalizeMatcherinoUrl('https://example.com/tournaments/1')).toBeNull();
        expect(extractMatcherinoBountyId('https://example.com/tournaments/1')).toBeNull();
    });

    test('resolveMatcherinoApiUrl uses dev proxy only on localhost development', () => {
        expect(shouldUseMatcherinoDevProxy()).toBe(false);
        expect(resolveMatcherinoApiUrl(MATCHERINO_BOUNTY_API)).toBe(MATCHERINO_BOUNTY_API);
    });
});

describe('matcherino payload parsing', () => {
    test('returns invalid_payload for empty bodies', () => {
        expect(parseMatcherinoBountyPayload(null)).toEqual({ ok: false, reason: 'invalid_payload' });
        expect(parseMatcherinoBountyPayload({ body: null })).toEqual({ ok: false, reason: 'invalid_payload' });
    });

    test('parses event metadata and sanitizes description', () => {
        const parsed = parseMatcherinoBountyPayload({
            body: {
                id: 42,
                title: ' Spring Cup ',
                description: '<b>Rules</b> apply\n\n**Be nice**',
                balance: 1550,
                totalBalance: 1550,
                status: 'created',
                startAt: '2026-01-01T12:00:00Z',
                meta: { goal: 10000, hideCrowdfunding: false },
                creator: { displayName: 'Host', avatar: 'https://cdn.matcherino.com/custom/a.png' },
                transactions: [
                    { id: 1, amount: 1000, displayName: 'Patron', createdAt: '2026-01-02T00:00:00Z' }
                ],
                rewards: [{ id: 9, title: 'Unlock stream', threshold: 5000, unlocked: false }]
            }
        });

        expect(parsed.ok).toBe(true);
        expect(parsed.bountyId).toBe('42');
        expect(parsed.balanceUsd).toBe(15.5);
        expect(parsed.goalUsd).toBe(100);
        expect(parsed.title).toBe('Spring Cup');
        expect(parsed.description).toContain('Rules');
        expect(parsed.description).not.toContain('<b>');
        expect(parsed.statusLabel).toBe('Scheduled');
        expect(parsed.organizerName).toBe('Host');
        expect(parsed.supporters).toHaveLength(1);
        expect(parsed.supporters[0].amountUsd).toBe(10);
        expect(parsed.stretchGoals[0].thresholdUsd).toBe(50);
    });

    test('converts goal and balance from Matcherino cents exactly once', () => {
        const parsed = parseMatcherinoBountyPayload({
            body: {
                id: 229341,
                title: 'Tournament 229341',
                balance: 500,
                goal: 1000,
                status: 'live',
                transactions: []
            }
        });

        expect(parsed.ok).toBe(true);
        expect(parsed.balanceUsd).toBe(5);
        expect(parsed.goalUsd).toBe(10);
    });

    test('converts meta.goal from cents (not raw dollars)', () => {
        const parsed = parseMatcherinoBountyPayload({
            body: {
                id: 1,
                title: 'Meta goal cup',
                balance: 0,
                status: 'created',
                meta: { goal: 1000 },
                transactions: []
            }
        });

        expect(parsed.goalUsd).toBe(10);
    });
});

describe('matcherino fetch helpers', () => {
    beforeEach(() => {
        clearMatcherinoBountyCache();
    });

    test('fetchMatcherinoBountyById handles http errors', async () => {
        const fetchFn = jest.fn().mockResolvedValue({ ok: false, status: 404 });
        const result = await fetchMatcherinoBountyById('99', { fetchFn });
        expect(result).toEqual({ ok: false, reason: 'http_error', status: 404 });
        expect(fetchFn).toHaveBeenCalledWith(`${MATCHERINO_BOUNTY_API}?id=99`);
    });

    test('fetchMatcherinoBountyById handles unpublished payloads', async () => {
        const fetchFn = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ status: 404, body: null })
        });
        const result = await fetchMatcherinoBountyById('11', { fetchFn });
        expect(result).toEqual({ ok: false, reason: 'not_found', status: 404 });
    });

    test('fetchMatcherinoBountyByUrl falls back to find-by-url when id missing', async () => {
        const pageUrl = 'https://matcherino.com/t/only-slug';
        const fetchFn = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                status: 200,
                body: {
                    id: 77,
                    title: 'Slug event',
                    balance: 0,
                    status: 'live',
                    transactions: []
                }
            })
        });

        const result = await fetchMatcherinoBountyByUrl(pageUrl, { fetchFn, ttlMs: 60000 });
        expect(result.ok).toBe(true);
        expect(result.bountyId).toBe('77');
        expect(fetchFn).toHaveBeenCalledWith(
            `${MATCHERINO_BOUNTY_FIND_URL_API}?url=${encodeURIComponent(pageUrl)}`
        );
    });

    test('fetchMatcherinoEventDetailsByUrl merges transaction list when bounty payload has none', async () => {
        const findById = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                status: 200,
                body: {
                    id: 5,
                    title: 'Funded',
                    balance: 2000,
                    status: 'live',
                    transactions: null
                }
            })
        });

        const transactionsList = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                body: [{ id: 2, amount: 1500, displayName: 'Donor', createdAt: '2026-01-03T00:00:00Z' }]
            })
        });

        const fetchFn = jest.fn((url) => {
            if (url.startsWith(MATCHERINO_BOUNTY_API)) {
                return findById(url);
            }
            if (url.includes('/transactions/list')) {
                return transactionsList(url);
            }
            return Promise.resolve({ ok: false, status: 404 });
        });

        const result = await fetchMatcherinoEventDetailsByUrl('https://matcherino.com/tournaments/5', {
            fetchFn
        });

        expect(result.ok).toBe(true);
        expect(result.supporters).toHaveLength(1);
        expect(result.supporters[0].nickname).toBe('Donor');
    });
});

describe('matcherino formatting helpers', () => {
    test('sanitizeMatcherinoPlainText strips markup', () => {
        expect(sanitizeMatcherinoPlainText('<script>x</script>Hello')).toBe('x Hello');
    });

    test('formatMatcherinoUsd renders currency', () => {
        expect(formatMatcherinoUsd(12)).toBe('$12');
        expect(formatMatcherinoUsd(12.5)).toBe('$12.50');
    });
});
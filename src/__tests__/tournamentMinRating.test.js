import {
    applyTournamentMinRatingFields,
    canSelfRegisterWithMinRating,
    evaluateTournamentRatingEligibility,
    formatMinRatingBadgeLabel,
    getSelfRegistrationBlockMessage,
    getTournamentMinRating,
    normalizeTournamentMinRating
} from '../utils/tournamentMinRating';

const sampleLeaderboard = [
    { username: 'ProPlayer', current_rating: 620 },
    { username: 'MidTier', current_rating: 480 },
    { username: 'LowElo', current_rating: 350 }
];

describe('tournamentMinRating normalization', () => {
    test('normalizeTournamentMinRating accepts positive integers and rejects empty/invalid', () => {
        expect(normalizeTournamentMinRating('')).toBeNull();
        expect(normalizeTournamentMinRating(null)).toBeNull();
        expect(normalizeTournamentMinRating(undefined)).toBeNull();
        expect(normalizeTournamentMinRating(0)).toBeNull();
        expect(normalizeTournamentMinRating(-10)).toBeNull();
        expect(normalizeTournamentMinRating('abc')).toBeNull();
        expect(normalizeTournamentMinRating('510.9')).toBe(510);
        expect(normalizeTournamentMinRating(500)).toBe(500);
    });

    test('applyTournamentMinRatingFields sets or omits minRating on tournament payload', () => {
        expect(applyTournamentMinRatingFields({ name: 'Cup' }, '')).toEqual({ name: 'Cup' });
        expect(applyTournamentMinRatingFields({ name: 'Cup', minRating: 400 }, '')).toEqual({ name: 'Cup' });
        expect(applyTournamentMinRatingFields({ name: 'Cup' }, 550)).toEqual({ name: 'Cup', minRating: 550 });
    });

    test('getTournamentMinRating reads normalized value from tournament', () => {
        expect(getTournamentMinRating({ minRating: '600' })).toBe(600);
        expect(getTournamentMinRating({})).toBeNull();
    });

    test('formatMinRatingBadgeLabel', () => {
        expect(formatMinRatingBadgeLabel(500)).toBe('MIN RATING: 500+');
    });
});

describe('tournamentMinRating eligibility', () => {
    const cup = { minRating: 500 };

    test('no requirement when minRating is unset', () => {
        expect(evaluateTournamentRatingEligibility({}, 'Anyone', sampleLeaderboard)).toEqual({
            kind: 'no_requirement'
        });
    });

    test('eligible when rating meets threshold (case-insensitive nickname)', () => {
        expect(evaluateTournamentRatingEligibility(cup, 'proplayer', sampleLeaderboard)).toEqual({
            kind: 'eligible',
            minRating: 500,
            rating: 620,
            username: 'ProPlayer'
        });
        expect(canSelfRegisterWithMinRating({ kind: 'eligible', minRating: 500, rating: 620 }, cup)).toBe(true);
    });

    test('below threshold blocks self-registration', () => {
        const eligibility = evaluateTournamentRatingEligibility(cup, 'MidTier', sampleLeaderboard);
        expect(eligibility).toEqual({
            kind: 'below_threshold',
            minRating: 500,
            rating: 480,
            username: 'MidTier'
        });
        expect(canSelfRegisterWithMinRating(eligibility, cup)).toBe(false);
        expect(getSelfRegistrationBlockMessage(eligibility)).toMatch(/Requires at least 500 rating/);
        expect(getSelfRegistrationBlockMessage(eligibility)).toMatch(/480/);
    });

    test('unranked player on free cup is blocked; matcherino cup can waitlist', () => {
        const eligibility = evaluateTournamentRatingEligibility(cup, 'UnknownNick', sampleLeaderboard);
        expect(eligibility.kind).toBe('unranked');
        expect(canSelfRegisterWithMinRating(eligibility, cup)).toBe(false);
        expect(
            canSelfRegisterWithMinRating(eligibility, { minRating: 500, matcherinoUrl: 'https://matcherino.com/t/x' })
        ).toBe(true);
        expect(getSelfRegistrationBlockMessage(eligibility)).toMatch(/not found in the current HotA Meta dataset/);
    });
});

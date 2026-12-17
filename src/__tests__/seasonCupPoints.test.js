import {
    aggregateSeasonStandingsFromTournaments,
    buildSeasonPointsAwardList,
    deriveKnockoutPlacements,
    pointsForPlacementRank,
    recomputeSeasonStandings,
    SEASON_POINTS_PRESETS,
    tournamentMayAwardSeasonPoints
} from '../utils/seasonCupPoints';

const finishedCup = (overrides = {}) => ({
    id: 'cup-1',
    status: 'Tournament Finished',
    type: 'kick-off',
    seasonId: '2026-s1',
    awardsSeasonPoints: true,
    seasonPointsPreset: SEASON_POINTS_PRESETS.FAST_CUP_STANDARD,
    maxPlayers: 8,
    loserBracket: false,
    winners: {
        '1st place': 'Alice',
        '2nd place': 'Bob',
        '3rd place': 'Carol'
    },
    bracket: {
        playoffPairs: [
            [
                { stage: 'Quarter-final', team1: 'Alice', team2: 'Eve', winner: 'Alice' },
                { stage: 'Quarter-final', team1: 'Bob', team2: 'Frank', winner: 'Bob' },
                { stage: 'Quarter-final', team1: 'Carol', team2: 'Grace', winner: 'Carol' },
                { stage: 'Quarter-final', team1: 'Dave', team2: 'Heidi', winner: 'Dave' }
            ],
            [
                { stage: 'Semi-final', team1: 'Alice', team2: 'Carol', winner: 'Alice' },
                { stage: 'Semi-final', team1: 'Bob', team2: 'Dave', winner: 'Bob' }
            ],
            [{ stage: 'Third Place', team1: 'Carol', team2: 'Dave', winner: 'Carol' }],
            [{ stage: 'Final', team1: 'Alice', team2: 'Bob', winner: 'Alice' }]
        ]
    },
    ...overrides
});

describe('seasonCupPoints', () => {
    test('pointsForPlacementRank uses Fast Cup standard and Major multiplier', () => {
        expect(pointsForPlacementRank(1)).toBe(100);
        expect(pointsForPlacementRank(2)).toBe(70);
        expect(pointsForPlacementRank(3)).toBe(45);
        expect(pointsForPlacementRank(4)).toBe(45);
        expect(pointsForPlacementRank(8)).toBe(25);
        expect(pointsForPlacementRank(9)).toBe(0);
        expect(pointsForPlacementRank(1, SEASON_POINTS_PRESETS.MAJOR_CUP)).toBe(200);
        expect(pointsForPlacementRank(5, SEASON_POINTS_PRESETS.MAJOR_CUP)).toBe(50);
    });

    test('deriveKnockoutPlacements assigns quarter-final losers to ranks 5–8', () => {
        const placements = deriveKnockoutPlacements({
            winners: finishedCup().winners,
            playoffPairs: finishedCup().bracket.playoffPairs
        });

        expect(placements.find((p) => p.name === 'Alice')?.rank).toBe(1);
        expect(placements.find((p) => p.name === 'Bob')?.rank).toBe(2);
        expect(placements.find((p) => p.name === 'Carol')?.rank).toBe(3);
        expect(placements.find((p) => p.name === 'Dave')?.rank).toBe(4);
        expect(
            placements
                .filter((p) => p.rank >= 5 && p.rank <= 8)
                .map((p) => p.name)
                .sort()
        ).toEqual(['Eve', 'Frank', 'Grace', 'Heidi']);
    });

    test('demo cups never award season points in live mode', () => {
        const demo = finishedCup({ isDemoCup: true });
        expect(tournamentMayAwardSeasonPoints(demo, { includeDemo: false })).toBe(false);
        expect(buildSeasonPointsAwardList(demo)).toEqual([]);
        expect(tournamentMayAwardSeasonPoints(demo, { includeDemo: true })).toBe(true);
    });

    test('demo player names are excluded in live mode', () => {
        const cup = finishedCup({
            winners: {
                '1st place': 'Alice (demo)',
                '2nd place': 'Bob',
                '3rd place': 'Carol'
            }
        });
        const awards = buildSeasonPointsAwardList(cup);
        expect(awards.some((a) => a.nickname.includes('(demo)'))).toBe(false);
        expect(awards.find((a) => a.nickname === 'Bob')?.points).toBe(70);
    });

    test('recomputeSeasonStandings is idempotent', () => {
        const tournaments = [finishedCup(), finishedCup({ id: 'cup-2', winners: { ...finishedCup().winners } })];
        const first = recomputeSeasonStandings(tournaments);
        const second = recomputeSeasonStandings(tournaments);

        expect(first).toEqual(second);
        expect(first.alice?.totalPoints).toBeGreaterThan(0);
    });

    test('aggregateSeasonStandings ranks by total points', () => {
        const major = finishedCup({
            id: 'major',
            seasonPointsPreset: SEASON_POINTS_PRESETS.MAJOR_CUP,
            winners: { '1st place': 'WinnerOnly', '2nd place': 'Runner', '3rd place': 'Third' },
            bracket: {
                playoffPairs: [[{ stage: 'Final', team1: 'WinnerOnly', team2: 'Runner', winner: 'WinnerOnly' }]]
            }
        });
        const rows = aggregateSeasonStandingsFromTournaments([major]);
        expect(rows.winneronly.totalPoints).toBe(200);
        expect(rows.winneronly.titles).toBe(1);
    });
});

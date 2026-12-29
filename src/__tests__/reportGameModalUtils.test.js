import { getReportModalAnchorGameIndex } from '../components/tournaments/homm3/reportGameModalUtils';

describe('getReportModalAnchorGameIndex', () => {
    const bo5Games = () =>
        Array.from({ length: 5 }, (_, gameId) => ({
            gameId,
            gameStatus: 'Not Started!',
            castle1: '',
            castle2: ''
        }));

    test('returns null for BO1', () => {
        expect(
            getReportModalAnchorGameIndex({
                type: 'bo-1',
                games: [{ gameId: 0 }]
            })
        ).toBeNull();
    });

    test('returns index of map with both castles and no winner (live map)', () => {
        const games = bo5Games();
        games[2].castle1 = 'Castle-Замок';
        games[2].castle2 = 'Rampart-Оплот';
        expect(
            getReportModalAnchorGameIndex({
                type: 'bo-5',
                score1: 1,
                score2: 1,
                games
            })
        ).toBe(2);
    });

    test('returns next map from series score when no live session', () => {
        const games = bo5Games();
        games[0].gameWinner = 'Alice';
        games[1].gameWinner = 'Bob';
        games[2].gameWinner = 'Alice';
        expect(
            getReportModalAnchorGameIndex({
                type: 'bo-5',
                score1: 2,
                score2: 1,
                games
            })
        ).toBe(3);
    });
});
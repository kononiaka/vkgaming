import { buildManualKickoffBracket, tournamentUsesManualBracketSeed } from '../utils/manualKickoffBracket';

const makePlayers = (names) =>
    Object.fromEntries(
        names.map((name, i) => [
            `id${i}`,
            { name, ratings: '1500', stars: 3 }
        ])
    );

describe('manualKickoffBracket', () => {
    test('tournamentUsesManualBracketSeed is true only when randomBracket is false', () => {
        expect(tournamentUsesManualBracketSeed({ type: 'kick-off', randomBracket: false })).toBe(true);
        expect(tournamentUsesManualBracketSeed({ type: 'kick-off', randomBracket: true })).toBe(false);
        expect(tournamentUsesManualBracketSeed({ type: 'league', randomBracket: false })).toBe(false);
    });

    test('buildManualKickoffBracket pads 3 players to semi bracket with one BYE', () => {
        const players = makePlayers(['Hunter', 'BossA', 'BossB']);
        const { playoffPairs, stageLabels } = buildManualKickoffBracket(
            {
                type: 'kick-off',
                maxPlayers: 3,
                randomBracket: false,
                tournamentPlayoffGames: '1',
                tournamentPlayoffGamesFinal: '1',
                tournamentPlayoffGamesThirdPlace: '1',
                loserBracket: false
            },
            players
        );

        expect(stageLabels).toEqual(['Semi-final', 'Third Place', 'Final']);
        expect(playoffPairs[0]).toHaveLength(2);
        const semiNames = playoffPairs[0].flatMap((pair) => [pair.team1, pair.team2]);
        expect(semiNames.filter((name) => name !== 'BYE').sort()).toEqual(['BossA', 'BossB', 'Hunter']);
        expect(semiNames).toContain('BYE');
    });

    test('buildManualKickoffBracket fills first round for 8 players', () => {
        const players = makePlayers(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
        const { playoffPairs, stageLabels } = buildManualKickoffBracket(
            {
                type: 'kick-off',
                maxPlayers: 8,
                randomBracket: false,
                tournamentPlayoffGames: '1',
                tournamentPlayoffGamesFinal: '1',
                tournamentPlayoffGamesThirdPlace: '1',
                loserBracket: false
            },
            players
        );

        expect(stageLabels).toContain('Quarter-final');
        expect(playoffPairs[0]).toHaveLength(4);
        const firstRoundNames = playoffPairs[0].flatMap((pair) => [pair.team1, pair.team2]);
        expect(firstRoundNames.sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
        expect(firstRoundNames.every((name) => name !== 'TBD')).toBe(true);
    });
});
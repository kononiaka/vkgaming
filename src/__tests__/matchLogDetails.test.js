import {
    buildMatchLogExpandedMaps,
    buildMatchLogMapRows,
    buildMatchLogRowTags,
    formatMatchLogRestartCounts,
    collectMatchLogCastleNames,
    collectMatchLogTemplateStrings,
    findBracketMatchForGame,
    formatMatchLogGameType,
    formatMatchLogListDate,
    getMatchLogRowCastles,
    matchLogIncludesCastle,
    matchLogIncludesTemplate,
    normalizeMatchLogGame,
    resolveMatchLogRecordingLinks
} from '../utils/matchLogDetails';
import {
    extractTwitchVideoId,
    getTwitchRecordingEmbedUrl,
    getTwitchVideosUrl,
    isTwitchRecordingUrl
} from '../utils/twitchUtils';

describe('matchLogDetails', () => {
    test('normalizeMatchLogGame keeps nested map data and stream metadata', () => {
        const game = normalizeMatchLogGame(
            {
                opponent1: 'Alice',
                opponent2: 'Bob',
                tournamentName: 'Test Cup',
                tournamentId: 'cup1',
                streamUrl: 'https://www.twitch.tv/caster1',
                games: [{ gameId: 0, castle1: 'Castle', castle2: 'Rampart', gameWinner: 'Alice' }]
            },
            'match-1'
        );

        expect(game.games).toHaveLength(1);
        expect(game.streamUrl).toContain('twitch.tv/caster1');
    });

    test('findBracketMatchForGame resolves pair by tournament id and player names', () => {
        const tournaments = {
            cup1: {
                name: 'Test Cup',
                status: 'Started!',
                bracket: {
                    playoffPairs: [
                        [
                            {
                                team1: 'Alice',
                                team2: 'Bob',
                                stage: 'Semi-final',
                                streamLogin: 'caster1'
                            }
                        ]
                    ]
                }
            }
        };

        const context = findBracketMatchForGame(tournaments, {
            tournamentId: 'cup1',
            opponent1: 'Alice',
            opponent2: 'Bob'
        });

        expect(context).toMatchObject({
            tournamentId: 'cup1',
            stageLabel: 'Semi-final'
        });
        expect(context.pair.streamLogin).toBe('caster1');
    });

    test('resolveMatchLogRecordingLinks prefers direct vod urls and adds channel archives', () => {
        const links = resolveMatchLogRecordingLinks(
            {
                opponent1: 'Alice',
                opponent2: 'Bob',
                twitchRecording: 'https://www.twitch.tv/videos/123456789',
                streamLogin: 'caster1'
            },
            null,
            {
                u1: { enteredNickname: 'Alice', twitch: 'https://www.twitch.tv/alice_streams' }
            }
        );

        expect(links.some((link) => link.url.includes('/videos/123456789'))).toBe(true);
        expect(links.some((link) => link.url.includes('/alice_streams/videos'))).toBe(true);
        expect(links.some((link) => link.url.includes('/caster1/videos'))).toBe(true);
    });

    test('formatMatchLogListDate formats ISO timestamps for list rows', () => {
        const formatted = formatMatchLogListDate('2026-11-20T23:24:35.878Z');
        expect(formatted).toContain('2026');
        expect(formatted).toContain('Nov');
        expect(formatted).toMatch(/,\s\d{2}:\d{2}$/);
        expect(formatted).not.toContain('T23:24');
    });

    test('formatMatchLogGameType normalizes series labels', () => {
        expect(formatMatchLogGameType('bo3')).toBe('BO-3');
        expect(formatMatchLogGameType('5')).toBe('BO-5');
        expect(formatMatchLogGameType('')).toBe(null);
    });

    test('normalizeMatchLogGame strips bilingual castle labels', () => {
        const game = normalizeMatchLogGame(
            {
                opponent1Castle: 'Cove-Пиратская бухта',
                opponent2Castle: 'Fortress-Болото'
            },
            'g1'
        );

        expect(game.opponent1Castle).toBe('Cove');
        expect(game.opponent2Castle).toBe('Fortress');
    });

    test('matchLogIncludesCastle matches nested map towns', () => {
        const game = normalizeMatchLogGame(
            {
                opponent1: 'A',
                opponent2: 'B',
                games: [{ castle1: 'Tower', castle2: 'Inferno' }]
            },
            'g2'
        );

        expect(collectMatchLogCastleNames(game)).toEqual(expect.arrayContaining(['Tower', 'Inferno']));
        expect(matchLogIncludesCastle(game, 'inferno')).toBe(true);
        expect(matchLogIncludesCastle(game, 'Cove')).toBe(false);
    });

    test('matchLogIncludesTemplate reads gameName and map template fields', () => {
        const game = normalizeMatchLogGame(
            {
                gameName: 'Jebus Cross',
                games: [{ template: '6lm10a', castle1: 'Castle', castle2: 'Rampart' }]
            },
            'g3'
        );

        expect(collectMatchLogTemplateStrings(game)).toEqual(expect.arrayContaining(['Jebus Cross', '6lm10a']));
        expect(matchLogIncludesTemplate(game, 'jebus')).toBe(true);
        expect(matchLogIncludesTemplate(game, '6lm')).toBe(true);
    });

    test('formatMatchLogRestartCounts uses 1.11 and 1.12 notation', () => {
        expect(formatMatchLogRestartCounts(0, 0)).toBe('');
        expect(formatMatchLogRestartCounts(1, 0)).toBe('1×1.11');
        expect(formatMatchLogRestartCounts(2, 1)).toBe('2×1.11, 1×1.12');
    });

    test('buildMatchLogExpandedMaps exposes per-side gold and restarts', () => {
        const maps = buildMatchLogExpandedMaps(
            normalizeMatchLogGame(
                {
                    opponent1: 'Alice',
                    opponent2: 'Bob',
                    gameName: 'Jebus Cross',
                    games: [
                        {
                            castle1: 'Castle',
                            castle2: 'Rampart',
                            color1: 'red',
                            color2: 'blue',
                            gold1: 900,
                            gold2: -5200,
                            restart1_111: 1,
                            restart2_111: 2,
                            restart2_112: 1,
                            gameWinner: 'Bob'
                        }
                    ]
                },
                'expanded'
            )
        );

        expect(maps).toHaveLength(1);
        expect(maps[0].template).toBe('Jebus Cross');
        expect(maps[0].gold1).toBe('+900');
        expect(maps[0].gold2).toBe('−5,200');
        expect(maps[0].restart1).toBe('1×1.11');
        expect(maps[0].restart2).toBe('2×1.11, 1×1.12');
    });

    test('buildMatchLogRowTags tolerates missing analytics fields', () => {
        const sparse = buildMatchLogRowTags(normalizeMatchLogGame({ opponent1: 'A', opponent2: 'B' }, 'sparse'));
        expect(sparse).toEqual([]);

        const rich = buildMatchLogRowTags(
            normalizeMatchLogGame(
                {
                    gameName: 'Jebus Cross',
                    games: [
                        { castle1: 'Castle', castle2: 'Rampart', gold1: 100, gold2: -100, restart1_111: 1 },
                        { castle1: 'Tower', castle2: 'Inferno' }
                    ]
                },
                'rich'
            )
        );

        expect(rich.some((tag) => tag.label === 'Jebus Cross')).toBe(true);
        expect(rich.some((tag) => tag.label === '2 maps')).toBe(true);
        expect(rich.some((tag) => tag.label === 'Gold bid')).toBe(true);
        expect(rich.some((tag) => tag.label.includes('↻'))).toBe(true);
    });

    test('getMatchLogRowCastles prefers normalized top-level towns', () => {
        const castles = getMatchLogRowCastles(
            normalizeMatchLogGame(
                {
                    opponent1Castle: 'Conflux-Сопряжение',
                    opponent2Castle: 'Castle-Замок'
                },
                'c1'
            )
        );

        expect(castles).toEqual({ castle1: 'Conflux', castle2: 'Castle' });
    });

    test('buildMatchLogMapRows falls back to top-level castles for legacy records', () => {
        const rows = buildMatchLogMapRows({
            opponent1: 'Alice',
            opponent2: 'Bob',
            opponent1Castle: 'Castle',
            opponent2Castle: 'Rampart',
            winner: 'Alice',
            games: []
        });

        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            castle1: 'Castle',
            castle2: 'Rampart',
            winner: 'Alice'
        });
    });
});

describe('twitch recording helpers', () => {
    test('detects twitch vod urls', () => {
        expect(isTwitchRecordingUrl('https://www.twitch.tv/videos/123456789')).toBe(true);
        expect(isTwitchRecordingUrl('https://www.twitch.tv/caster1')).toBe(false);
    });

    test('builds embed url for twitch vod', () => {
        expect(getTwitchRecordingEmbedUrl('https://www.twitch.tv/videos/123456789')).toContain('video=123456789');
        expect(extractTwitchVideoId('https://www.twitch.tv/videos/123456789')).toBe('123456789');
    });

    test('builds channel vod archive url', () => {
        expect(getTwitchVideosUrl('caster1')).toBe('https://www.twitch.tv/caster1/videos');
    });
});

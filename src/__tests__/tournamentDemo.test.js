import {
    DEMO_PLAYER_NAME_SUFFIX,
    DEMO_VIEW_MODE_STORAGE_KEY,
    DEMO_VIEW_MODES,
    hasDemoPlayerNameSuffix,
    isDemoBracketMatch,
    isDemoCup,
    isDemoGazetteEvent,
    isDemoMatchRecord,
    isDemoTournament,
    isKnownDemoTournamentName,
    readStoredDemoViewMode,
    resolveDemoCupPlayerDisplayName,
    stripDemoPlayerSuffix,
    withDemoPlayerSuffix
} from '../utils/tournamentDemo';

describe('tournamentDemo', () => {
    test('suffix helpers are idempotent', () => {
        expect(withDemoPlayerSuffix('Chester')).toBe(`Chester${DEMO_PLAYER_NAME_SUFFIX}`);
        expect(withDemoPlayerSuffix(`Imrael${DEMO_PLAYER_NAME_SUFFIX}`)).toBe(`Imrael${DEMO_PLAYER_NAME_SUFFIX}`);
        expect(hasDemoPlayerNameSuffix(`Condor_Awful${DEMO_PLAYER_NAME_SUFFIX}`)).toBe(true);
        expect(stripDemoPlayerSuffix(`Condor_Awful${DEMO_PLAYER_NAME_SUFFIX}`)).toBe('Condor_Awful');
    });

    test('isDemoCup reads boolean flag only', () => {
        expect(isDemoCup({ isDemoCup: true })).toBe(true);
        expect(isDemoCup({ isDemoCup: false })).toBe(false);
        expect(isDemoCup({})).toBe(false);
        expect(isDemoCup(null)).toBe(false);
    });

    test('resolveDemoCupPlayerDisplayName applies suffix only on demo cups', () => {
        expect(resolveDemoCupPlayerDisplayName({ isDemoCup: true }, 'Chester')).toBe(
            `Chester${DEMO_PLAYER_NAME_SUFFIX}`
        );
        expect(resolveDemoCupPlayerDisplayName({ isDemoCup: false }, 'Chester')).toBe('Chester');
        expect(resolveDemoCupPlayerDisplayName(null, 'Chester')).toBe('Chester');
    });

    test('detects legacy demo tournament titles', () => {
        expect(isKnownDemoTournamentName('Matcherino Test Cup')).toBe(true);
        expect(isDemoTournament({ name: 'Pre-release tournament' })).toBe(true);
    });

    test('treats cups with (demo) roster or podium as demo tournaments', () => {
        expect(
            isDemoTournament({
                name: 'VK-Gaming XII',
                winners: { '1st place': `Chester${DEMO_PLAYER_NAME_SUFFIX}` }
            })
        ).toBe(true);
        expect(
            isDemoTournament({
                name: 'Open Cup',
                players: { a: { name: `Imrael${DEMO_PLAYER_NAME_SUFFIX}` } }
            })
        ).toBe(true);
        expect(isDemoTournament({ name: 'Open Cup', players: { a: { name: 'Chester' } } })).toBe(false);
    });

    test('isDemoBracketMatch catches demo player pair', () => {
        expect(isDemoBracketMatch({ tournament: { name: 'Open Cup' }, team1: 'A', team2: 'B (demo)' })).toBe(true);
    });

    test('isDemoMatchRecord uses match log opponent fields', () => {
        expect(
            isDemoMatchRecord({
                tournamentName: 'VK-Gaming-3',
                opponent1: 'Xedoss (demo)',
                opponent2: 'Ramzes (demo)'
            })
        ).toBe(true);
        expect(
            isDemoMatchRecord({
                tournamentName: 'Spring Cup',
                opponent1: 'Alice',
                opponent2: 'Bob'
            })
        ).toBe(false);
    });

    test('isDemoGazetteEvent flags isDemoCup cups', () => {
        expect(isDemoGazetteEvent({ cup: { id: 'x', name: 'Smoke Cup', isDemoCup: true } })).toBe(true);
        expect(isDemoGazetteEvent({ cup: { id: 'x', name: 'Open Cup' } })).toBe(false);
    });

    test('readStoredDemoViewMode defaults to live', () => {
        const previous = window.localStorage.getItem(DEMO_VIEW_MODE_STORAGE_KEY);
        window.localStorage.removeItem(DEMO_VIEW_MODE_STORAGE_KEY);
        expect(readStoredDemoViewMode()).toBe(DEMO_VIEW_MODES.LIVE);
        if (previous != null) {
            window.localStorage.setItem(DEMO_VIEW_MODE_STORAGE_KEY, previous);
        }
    });
});

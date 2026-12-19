import { HOTA_TEMPLATE_PRESET_IDS } from '../constants/hotaPresets';
import {
    getStrictCastleBorderColor,
    isStrictCastlePickBlocked,
    resolveStrictCastlePick,
    validateGameCastlePair,
    validateReportStrictCastles
} from '../utils/strictCastlePickRules';
import { isStrictCastlePickEnabled } from '../utils/tournamentVisibility';

const apiRow = (name, total, liveGames = 0) => ({ name, total, liveGames });

describe('resolveStrictCastlePick', () => {
    test('defaults to false for legacy tournaments without the field', () => {
        expect(resolveStrictCastlePick({ name: 'Old cup' })).toBe(false);
        expect(isStrictCastlePickEnabled({ name: 'Old cup' })).toBe(false);
    });

    test('honours explicit true and false', () => {
        expect(resolveStrictCastlePick({ strictCastlePick: true })).toBe(true);
        expect(resolveStrictCastlePick({ strictCastlePick: false })).toBe(false);
    });

    test('infers strict for JC_OUTCAST when field omitted', () => {
        expect(
            resolveStrictCastlePick({
                templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST
            })
        ).toBe(true);
    });

    test('allows opting out of JC_OUTCAST default', () => {
        expect(
            resolveStrictCastlePick({
                templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_OUTCAST,
                strictCastlePick: false
            })
        ).toBe(false);
    });
});

describe('strict castle border and blocking', () => {
    const castles = [
        apiRow('Castle-Замок', 3),
        apiRow('Rampart-Оплот', 1),
        apiRow('Tower-Башня', 2)
    ];

    test('open pick mode uses neutral borders', () => {
        expect(
            getStrictCastleBorderColor({
                castleName: 'Castle-Замок',
                strictCastlePick: false,
                availableCastles: castles
            })
        ).toBe('#CCCCCC');
    });

    test('blocks max-use castle in normal strict mode', () => {
        expect(
            isStrictCastlePickBlocked({
                castleName: 'Castle-Замок',
                strictCastlePick: true,
                availableCastles: castles
            })
        ).toBe(true);
        expect(
            isStrictCastlePickBlocked({
                castleName: 'Rampart-Оплот',
                strictCastlePick: true,
                availableCastles: castles
            })
        ).toBe(false);
    });

    test('blocks yellow max castle in 11/12 mark state', () => {
        const elevenTwelveOverrides = { 'Castle-Замок': null, 'Rampart-Оплот': null };
        expect(
            isStrictCastlePickBlocked({
                castleName: 'Castle-Замок',
                strictCastlePick: true,
                availableCastles: castles,
                castleMarkOverrides: elevenTwelveOverrides
            })
        ).toBe(true);
    });

    test('mock mode ignores strict blocking', () => {
        expect(
            isStrictCastlePickBlocked({
                castleName: 'Castle-Замок',
                strictCastlePick: true,
                mockMode: true,
                availableCastles: castles
            })
        ).toBe(false);
    });
});

describe('validateReportStrictCastles', () => {
    const ctx = {
        strictCastlePick: true,
        mockMode: false,
        availableCastles: [apiRow('Castle-Замок', 5), apiRow('Rampart-Оплот', 1)],
        castleMarkOverrides: {}
    };

    test('skips validation when strict pick is off (legacy cups)', () => {
        expect(
            validateReportStrictCastles({
                ...ctx,
                strictCastlePick: false,
                isSeriesMatch: false,
                castle1: 'Castle-Замок',
                castle2: 'Castle-Замок'
            })
        ).toEqual([]);
    });

    test('skips validation in test / mock reporting', () => {
        expect(
            validateReportStrictCastles({
                ...ctx,
                mockMode: true,
                isSeriesMatch: false,
                castle1: 'Castle-Замок',
                castle2: 'Castle-Замок'
            })
        ).toEqual([]);
    });

    test('rejects duplicate castles and overpicked towns', () => {
        const errors = validateGameCastlePair({
            ...ctx,
            castle1: 'Castle-Замок',
            castle2: 'Castle-Замок',
            gameLabel: 'Match'
        });
        expect(errors.length).toBeGreaterThanOrEqual(2);

        const overpick = validateReportStrictCastles({
            ...ctx,
            isSeriesMatch: false,
            castle1: 'Castle-Замок',
            castle2: 'Rampart-Оплот'
        });
        expect(overpick[0]).toMatch(/Castle is not allowed/i);
    });

    test('validates each game in a series', () => {
        const errors = validateReportStrictCastles({
            ...ctx,
            isSeriesMatch: true,
            gameResults: [
                { castle1: 'Castle-Замок', castle2: 'Rampart-Оплот' },
                { castle1: '', castle2: '' }
            ]
        });
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/Game 1/);
    });
});
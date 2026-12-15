import { mulberry32, seededShuffle } from '../utils/seededRandom';
import {
    DRAW_MODES,
    buildKickoffPairPlacement,
    buildKickoffPairsFromSeedOrder,
    computeDrawSeedOrder,
    resolveDrawMode,
    validateKickoffSeedOrder
} from '../utils/liveDraw';
import {
    MARBLE_RACE_FORCE_FINISH_TICKS,
    MARBLE_RACE_MAX_TICKS,
    runMarbleRaceToCompletion,
    simulateMarbleRaceFinishOrder
} from '../utils/marbleRaceSim';

describe('seededRandom', () => {
    test('mulberry32 is deterministic for the same seed', () => {
        const a = mulberry32(42);
        const b = mulberry32(42);
        const seqA = Array.from({ length: 5 }, () => a());
        const seqB = Array.from({ length: 5 }, () => b());
        expect(seqA).toEqual(seqB);
    });

    test('seededShuffle is deterministic', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        expect(seededShuffle(ids, 99)).toEqual(seededShuffle(ids, 99));
        expect(seededShuffle(ids, 99)).not.toEqual(seededShuffle(ids, 100));
    });
});

describe('liveDraw', () => {
    test('resolveDrawMode maps legacy randomBracket to wheel', () => {
        expect(resolveDrawMode({ type: 'kick-off', randomBracket: true })).toBe(DRAW_MODES.WHEEL);
        expect(resolveDrawMode({ type: 'kick-off', randomBracket: false })).toBeNull();
        expect(resolveDrawMode({ type: 'kick-off', drawMode: DRAW_MODES.MARBLES })).toBe(DRAW_MODES.MARBLES);
    });

    test('computeDrawSeedOrder produces duplicate-free bracket orders', () => {
        for (const size of [4, 8, 16]) {
            const ids = Array.from({ length: size }, (_, i) => `p${i}`);
            const wheelOrder = computeDrawSeedOrder(DRAW_MODES.WHEEL, 12345, ids);
            const marbleOrder = computeDrawSeedOrder(DRAW_MODES.MARBLES, 12345, ids);
            expect(validateKickoffSeedOrder(wheelOrder, size, size / 2)).toBe(true);
            expect(validateKickoffSeedOrder(marbleOrder, size, size / 2)).toBe(true);
        }
    });

    test('marble race finish order is stable for a seed', () => {
        const ids = ['p0', 'p1', 'p2', 'p3'];
        const first = simulateMarbleRaceFinishOrder(7, ids);
        const second = simulateMarbleRaceFinishOrder(7, ids);
        expect(first).toEqual(second);
    });

    test('marble race finishes every participant within a finite tick budget', () => {
        for (const size of [4, 8, 16]) {
            const ids = Array.from({ length: size }, (_, i) => `player-${i}`);
            const { finishOrder, ticks } = runMarbleRaceToCompletion(42_001 + size, ids);
            expect(finishOrder).toHaveLength(size);
            expect(new Set(finishOrder).size).toBe(size);
            expect(ticks).toBeLessThanOrEqual(MARBLE_RACE_MAX_TICKS + MARBLE_RACE_FORCE_FINISH_TICKS);
        }
    });

    test('marble race revealed order count matches participant count (N)', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        const { finishOrder } = runMarbleRaceToCompletion(999, ids);
        expect(finishOrder.length).toBe(ids.length);
    });

    test('buildKickoffPairsFromSeedOrder fills bracket slots in draw order', () => {
        const template = [
            ['TBD', 'TBD'],
            ['TBD', 'TBD']
        ];
        const playersById = {
            a: { name: 'Alice' },
            b: { name: 'Bob' },
            c: { name: 'Cara' },
            d: { name: 'Dan' }
        };
        const pairs = buildKickoffPairsFromSeedOrder(template, ['a', 'b', 'c', 'd'], playersById);
        expect(pairs[0][0]).toBe('Alice');
        expect(pairs[1][0]).toBe('Bob');
        expect(pairs[0][1]).toBe('Cara');
        expect(pairs[1][1]).toBe('Dan');
    });

    test('buildKickoffPairPlacement matches legacy slot order', () => {
        let pairs = [
            ['TBD', 'TBD'],
            ['TBD', 'TBD']
        ];
        pairs = buildKickoffPairPlacement(pairs, 0, 'A');
        pairs = buildKickoffPairPlacement(pairs, 1, 'B');
        pairs = buildKickoffPairPlacement(pairs, 2, 'C');
        pairs = buildKickoffPairPlacement(pairs, 3, 'D');
        expect(pairs).toEqual([
            ['A', 'C'],
            ['B', 'D']
        ]);
    });
});
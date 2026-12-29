import { pickHomeOpenCups } from '../utils/homeOpenCups';

describe('pickHomeOpenCups', () => {
    const base = {
        openReg: {
            name: 'Open Cup',
            status: 'Registration Started',
            visibility: 'public',
            players: { a: { name: 'A', status: 'confirmed' } },
            date: '2026-02-01T12:00:00.000Z'
        },
        live: {
            name: 'Live Cup',
            status: 'Started!',
            visibility: 'public',
            players: {},
            date: '2026-01-01T12:00:00.000Z'
        },
        demo: {
            name: 'Demo Cup',
            status: 'Registration Started',
            visibility: 'public',
            isDemoCup: true,
            players: {}
        },
        finished: {
            name: 'Old Cup',
            status: 'Tournament Finished',
            visibility: 'public',
            players: {}
        }
    };

    test('returns registration and live public cups, live first', () => {
        const cups = pickHomeOpenCups(
            { live: base.live, openReg: base.openReg, finished: base.finished },
            { includeDemo: true }
        );
        expect(cups.map((c) => c.tournament.name)).toEqual(['Live Cup', 'Open Cup']);
    });

    test('excludes demo cups in LIVE audience mode', () => {
        const cups = pickHomeOpenCups({ demo: base.demo, openReg: base.openReg }, { includeDemo: false });
        expect(cups).toHaveLength(1);
        expect(cups[0].id).toBe('openReg');
    });
});
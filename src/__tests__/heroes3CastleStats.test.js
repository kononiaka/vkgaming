import { normalizeHotaFactionRows } from '../api/hotaMeta';
import {
    KONOPLAY_SAMPLE_NOTE_THRESHOLD,
    META_MIN_SAMPLE,
    normalizeKonoplayCastleRows,
    summarizeKonoplayCupTotals
} from '../utils/tournamentMetaStats';

describe('normalizeHotaFactionRows', () => {
    test('maps ranked stats rows from factions/stats shape', () => {
        const rows = normalizeHotaFactionRows([
            {
                faction_id: 11,
                faction_name: 'Bulwark',
                games: 1000,
                winrate: 56,
                pick_rate: 3.6
            },
            {
                faction_id: 0,
                faction_name: 'Castle',
                games: 500,
                winrate: 49.1,
                pick_rate: 12.1
            }
        ]);

        expect(rows).toHaveLength(2);
        expect(rows[0].faction_name).toBe('Bulwark');
        expect(rows[0].faction_id).toBe(11);
        expect(rows[1].faction_name).toBe('Castle');
    });

    test('drops metadata-only rows without game counts', () => {
        const rows = normalizeHotaFactionRows([
            { id: 0, name: 'Castle', icon: 'https://example.com/castle.webp' }
        ]);
        expect(rows).toEqual([]);
    });

    test('unwraps legacy sparse object payloads', () => {
        const rows = normalizeHotaFactionRows({
            0: { faction_id: 0, faction_name: 'Castle', games: 10, winrate: 50 },
            3: { faction_id: 3, faction_name: 'Inferno', games: 20, winrate: 52 }
        });
        expect(rows.map((r) => r.faction_name)).toEqual(['Inferno', 'Castle']);
    });
});

describe('normalizeKonoplayCastleRows', () => {
    test('merges Bulwark into Kronverk and marks small samples', () => {
        expect(KONOPLAY_SAMPLE_NOTE_THRESHOLD).toBeGreaterThan(META_MIN_SAMPLE);

        const rows = normalizeKonoplayCastleRows([
            { id: 'Kronverk', name: 'Kronverk', win: 20, lose: 15, total: 35 },
            { id: 'Bulwark', name: 'Bulwark', win: 5, lose: 3, total: 8 }
        ]);

        expect(rows).toHaveLength(1);
        const kron = rows[0];
        expect(kron.name).toBe('Kronverk');
        expect(kron.win).toBe(25);
        expect(kron.lose).toBe(18);
        expect(kron.total).toBe(43);
        expect(kron.smallSample).toBe(false);
        expect(kron.sampleReliable).toBe(true);
    });

    test('summarizeKonoplayCupTotals uses wins as map count when balanced', () => {
        const rows = normalizeKonoplayCastleRows([
            { id: 'Castle', name: 'Castle', win: 10, lose: 8, total: 18 },
            { id: 'Rampart', name: 'Rampart', win: 8, lose: 10, total: 18 }
        ]);
        const totals = summarizeKonoplayCupTotals(rows);
        expect(totals.mapGames).toBe(18);
        expect(totals.wins).toBe(18);
        expect(totals.losses).toBe(18);
        expect(totals.totalsConsistent).toBe(true);
        expect(totals.castles).toBe(2);
    });
});
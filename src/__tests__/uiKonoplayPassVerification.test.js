/**
 * Step 4 — automated checks for UI_KONOPLAY_PASS / ui_konoplay_com.md
 */
import fs from 'fs';
import path from 'path';
import { buildTournamentListMetaParts } from '../utils/tournamentListCardMeta';
import { isPairOnAir, isPairLive } from '../utils/matchCenterData';
import { filterGazetteIssuesForLiveAudience } from '../utils/gazetteDemoFilter';
import { readStoredDemoViewMode, DEMO_VIEW_MODES } from '../utils/tournamentDemo';
import { formatCastleDisplayName } from '../utils/castleDisplayName';

const readRootCss = () => fs.readFileSync(path.join(__dirname, '..', 'index.css'), 'utf8');

describe('UI KonoPlay pass — automated verification (step 4)', () => {
    test('showcase radius tokens are 8–12px; strict modals stay 2px', () => {
        const css = readRootCss();
        expect(css).toMatch(/--radius-sm:\s*8px/);
        expect(css).toMatch(/--radius-md:\s*10px/);
        expect(css).toMatch(/--radius-strict:\s*2px/);
    });

    test('LIVE on-air does not fire on schedule-only pairs', () => {
        const pastSchedule = { scheduledAt: '2020-01-01T12:00:00.000Z', games: [] };
        expect(isPairLive(pastSchedule)).toBe(true);
        expect(isPairOnAir(pastSchedule)).toBe(false);
    });

    test('tournament list meta ribbon includes status, slots, and optional prize', () => {
        const parts = buildTournamentListMetaParts({
            statusLabel: 'Registration',
            tournament: { type: 'kick-off' },
            confirmedCount: 3,
            maxPlayers: 8,
            prizeLabel: '$50 pool',
            t: (key) => (key === 'format.solo' ? '1v1' : key)
        });
        expect(parts[0]).toBe('Registration');
        expect(parts).toContain('3/8');
        expect(parts).toContain('$50 pool');
    });

    test('guest LIVE mode hides demo Gazette issues', () => {
        const issues = [
            { headline: 'Real cup final', winnerName: 'Imrael', loserName: 'Chester' },
            { headline: 'Smoke upset', winnerName: 'Alice (demo)', loserName: 'Bob (demo)' }
        ];
        const live = filterGazetteIssuesForLiveAudience(issues, false);
        expect(live).toHaveLength(1);
        expect(live[0].headline).toBe('Real cup final');
    });

    test('demo view defaults to LIVE for stored preference', () => {
        expect(readStoredDemoViewMode()).toBe(DEMO_VIEW_MODES.LIVE);
    });

    test('castle labels are single-language per locale (no Tower-Башня on EN)', () => {
        expect(formatCastleDisplayName('Tower-Башня', 'en')).toBe('Tower');
        expect(formatCastleDisplayName('Tower', 'ru')).toBe('Башня');
    });
});
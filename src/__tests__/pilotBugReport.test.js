import {
    buildPilotBugReportContext,
    buildPilotBugSummary,
    getPilotBugReportCooldownRemainingMs,
    markPilotBugReportCooldown,
    PILOT_BUG_REPORT_COOLDOWN_MS,
    PILOT_BUG_REPORT_STORAGE_KEY,
    validatePilotBugReportForm
} from '../utils/pilotBugReport';

describe('pilotBugReport utils', () => {
    test('buildPilotBugReportContext collects safe page and cup fields', () => {
        const context = buildPilotBugReportContext({
            tournamentId: 'cup-abc',
            matchId: '0-1',
            strictCastlePick: true,
            viewMode: 'LIVE',
            pageWindow: {
                location: {
                    href: 'https://konoplay.com/#/tournaments/homm3/cup-abc',
                    hash: '#/tournaments/homm3/cup-abc'
                },
                navigator: { userAgent: 'jest-agent' }
            }
        });

        expect(context.tournamentId).toBe('cup-abc');
        expect(context.matchId).toBe('0-1');
        expect(context.strictCastlePick).toBe(true);
        expect(context.viewMode).toBe('LIVE');
        expect(context.href).toContain('cup-abc');
        expect(context.userAgent).toBe('jest-agent');
        expect(context.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    test('validatePilotBugReportForm enforces description length and optional URL', () => {
        expect(validatePilotBugReportForm({ description: 'short' }).ok).toBe(false);
        expect(
            validatePilotBugReportForm({
                description: 'The bracket did not refresh after reporting a game.'
            }).ok
        ).toBe(true);
        expect(
            validatePilotBugReportForm({
                description: 'Castle pick UI looks wrong on mobile Safari.',
                screenshotUrl: 'ftp://bad'
            }).ok
        ).toBe(false);
        expect(
            validatePilotBugReportForm({
                description: 'Castle pick UI looks wrong on mobile Safari.',
                screenshotUrl: 'https://example.com/clip'
            }).ok
        ).toBe(true);
    });

    test('buildPilotBugSummary trims to summary line', () => {
        expect(buildPilotBugSummary('First line\nsecond')).toBe('First line');
    });

    test('client cooldown helpers use localStorage', () => {
        const store = {};
        Object.defineProperty(window, 'localStorage', {
            configurable: true,
            value: {
                getItem: (key) => store[key] || null,
                setItem: (key, value) => {
                    store[key] = value;
                }
            }
        });

        const now = 1_000_000;
        markPilotBugReportCooldown(now);
        expect(store[PILOT_BUG_REPORT_STORAGE_KEY]).toBe(String(now + PILOT_BUG_REPORT_COOLDOWN_MS));
        expect(getPilotBugReportCooldownRemainingMs(now + 1000)).toBe(PILOT_BUG_REPORT_COOLDOWN_MS - 1000);
        expect(getPilotBugReportCooldownRemainingMs(now + PILOT_BUG_REPORT_COOLDOWN_MS + 1)).toBe(0);
    });
});

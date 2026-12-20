import {
    buildPilotBugReportContext,
    buildPilotBugReportPayload,
    buildPilotBugSummary,
    formatPilotBugReportClipboard,
    getPilotBugReportCooldownRemainingMs,
    markPilotBugReportCooldown,
    PILOT_BUG_REPORT_COOLDOWN_MS,
    PILOT_BUG_REPORT_STORAGE_KEY,
    PILOT_BUG_REPORT_STATUSES,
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

    test('buildPilotBugReportPayload matches pilotBugReports v1 schema', () => {
        const context = buildPilotBugReportContext({
            tournamentId: 'cup-1',
            matchId: 'm-1',
            viewMode: 'LIVE',
            strictCastlePick: false,
            pageWindow: {
                location: { href: 'https://konoplay.com/', hash: '#/tournaments/homm3/cup-1' },
                navigator: { userAgent: 'jest' }
            }
        });

        const payload = buildPilotBugReportPayload({
            message: 'Something broke during castle pick flow.',
            screenshotUrl: 'https://example.com/clip',
            context,
            reporterUid: 'twitch:123'
        });

        expect(PILOT_BUG_REPORT_STATUSES).toContain(payload.status);
        expect(payload.status).toBe('new');
        expect(payload.message.length).toBeGreaterThanOrEqual(10);
        expect(typeof payload.createdAt).toBe('number');
        expect(payload.route).toBe('#/tournaments/homm3/cup-1');
        expect(payload.reporterUid).toBe('twitch:123');
        expect(payload.mode).toBe('LIVE');
        expect(payload.tournamentId).toBe('cup-1');
        expect(payload.screenshotUrl).toBe('https://example.com/clip');
    });

    test('formatPilotBugReportClipboard includes message and ids', () => {
        const text = formatPilotBugReportClipboard('rep-1', {
            status: 'new',
            createdAt: 1_700_000_000_000,
            route: '#/live',
            message: 'Bracket stuck after report.'
        });
        expect(text).toContain('rep-1');
        expect(text).toContain('Bracket stuck after report.');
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

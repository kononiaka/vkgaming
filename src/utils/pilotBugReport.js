import { PILOT_BUG_KNOWN_UI_NOTES } from './tournamentCardUi';

export const PILOT_BUG_REPORT_COOLDOWN_MS = 45_000;
export const PILOT_BUG_REPORT_STORAGE_KEY = 'konoplay.pilotBugReport.cooldownUntil';

export const PILOT_BUG_DESCRIPTION_MIN = 10;
export const PILOT_BUG_DESCRIPTION_MAX = 1000;
export const PILOT_BUG_SCREENSHOT_URL_MAX = 500;

/** @type {readonly ['new', 'triaged', 'fixed', 'wontfix']} */
export const PILOT_BUG_REPORT_STATUSES = Object.freeze(['new', 'triaged', 'fixed', 'wontfix']);

const URL_PATTERN = /^https?:\/\/.+/i;

/**
 * @param {{
 *   tournamentId?: string | null,
 *   matchId?: string | null,
 *   strictCastlePick?: boolean | null,
 *   viewMode?: 'LIVE' | 'DEMO' | null,
 *   extraContext?: Record<string, unknown> | null,
 *   pageWindow?: Window | null
 * }}
 */
export const buildPilotBugReportContext = ({
    tournamentId = null,
    matchId = null,
    strictCastlePick = null,
    viewMode = null,
    extraContext = null,
    pageWindow = null
}) => {
    const win = pageWindow || (typeof window !== 'undefined' ? window : null);

    const context = {
        href: win?.location?.href ? String(win.location.href).slice(0, 500) : '',
        hash: win?.location?.hash ? String(win.location.hash).slice(0, 200) : '',
        tournamentId: tournamentId ? String(tournamentId).trim().slice(0, 64) : null,
        matchId: matchId ? String(matchId).trim().slice(0, 64) : null,
        viewMode: viewMode === 'DEMO' ? 'DEMO' : viewMode === 'LIVE' ? 'LIVE' : null,
        strictCastlePick: strictCastlePick === true ? true : strictCastlePick === false ? false : null,
        userAgent: win?.navigator?.userAgent ? String(win.navigator.userAgent).slice(0, 500) : '',
        timestamp: new Date().toISOString()
    };

    if (extraContext && typeof extraContext === 'object' && !Array.isArray(extraContext)) {
        context.extra = extraContext;
    }

    return context;
};

/**
 * @param {{ description?: string, screenshotUrl?: string }}
 * @returns {{ ok: true, description: string, screenshotUrl: string } | { ok: false, message: string }}
 */
export const validatePilotBugReportForm = ({ description = '', screenshotUrl = '' } = {}) => {
    const trimmedDescription = String(description || '').trim();
    const trimmedUrl = String(screenshotUrl || '').trim();

    if (trimmedDescription.length < PILOT_BUG_DESCRIPTION_MIN) {
        return {
            ok: false,
            message: `Please describe the issue (${PILOT_BUG_DESCRIPTION_MIN}–${PILOT_BUG_DESCRIPTION_MAX} characters).`
        };
    }

    if (trimmedDescription.length > PILOT_BUG_DESCRIPTION_MAX) {
        return {
            ok: false,
            message: `Description is too long (max ${PILOT_BUG_DESCRIPTION_MAX} characters).`
        };
    }

    if (trimmedUrl) {
        if (trimmedUrl.length > PILOT_BUG_SCREENSHOT_URL_MAX) {
            return { ok: false, message: 'Screenshot / clip link is too long.' };
        }
        if (!URL_PATTERN.test(trimmedUrl)) {
            return { ok: false, message: 'Screenshot link must start with http:// or https://' };
        }
    }

    return { ok: true, description: trimmedDescription, screenshotUrl: trimmedUrl };
};

/**
 * @param {number} [now]
 * @returns {number}
 */
export const getPilotBugReportCooldownRemainingMs = (now = Date.now()) => {
    if (typeof window === 'undefined') {
        return 0;
    }

    try {
        const raw = window.localStorage.getItem(PILOT_BUG_REPORT_STORAGE_KEY);
        const until = Number(raw);
        if (!Number.isFinite(until) || until <= now) {
            return 0;
        }
        return until - now;
    } catch {
        return 0;
    }
};

/** @param {number} [now] */
export const markPilotBugReportCooldown = (now = Date.now()) => {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.localStorage.setItem(PILOT_BUG_REPORT_STORAGE_KEY, String(now + PILOT_BUG_REPORT_COOLDOWN_MS));
    } catch {
        // ignore
    }
};

/**
 * @param {string} description
 */
export const buildPilotBugSummary = (description) => {
    const line = String(description || '')
        .trim()
        .split(/\r?\n/)[0]
        .trim();
    if (!line) {
        return 'HotA pilot bug report';
    }
    return line.length > 160 ? `${line.slice(0, 157)}…` : line;
};

/**
 * @param {object} context
 */
export const formatPilotBugContextBlock = (context) => {
    const lines = [
        `Page: ${context.href || 'n/a'}`,
        context.hash ? `Hash: ${context.hash}` : null,
        context.tournamentId ? `Tournament: ${context.tournamentId}` : null,
        context.matchId ? `Match: ${context.matchId}` : null,
        context.viewMode ? `View: ${context.viewMode}` : null,
        context.strictCastlePick != null ? `strictCastlePick: ${context.strictCastlePick}` : null,
        context.timestamp ? `Client time: ${context.timestamp}` : null,
        `Known UI: ${PILOT_BUG_KNOWN_UI_NOTES}`
    ].filter(Boolean);

    return lines.join('\n');
};

/**
 * RTDB record for `pilotBugReports/{reportId}` (v1 schema).
 *
 * @param {{
 *   message: string,
 *   screenshotUrl?: string,
 *   context: ReturnType<typeof buildPilotBugReportContext>,
 *   reporterUid: string
 * }}
 */
export const buildPilotBugReportPayload = ({ message, screenshotUrl = '', context, reporterUid }) => {
    const routeSource = context.hash || context.href || '';
    const route = routeSource ? String(routeSource).trim().slice(0, 500) : '/';

    /** @type {Record<string, unknown>} */
    const payload = {
        message: String(message).trim(),
        createdAt: Date.now(),
        route,
        reporterUid: String(reporterUid).trim(),
        status: 'new'
    };

    if (context.tournamentId) {
        payload.tournamentId = context.tournamentId;
    }
    if (context.matchId) {
        payload.matchId = context.matchId;
    }
    if (context.viewMode === 'LIVE' || context.viewMode === 'DEMO') {
        payload.mode = context.viewMode;
    }
    if (context.strictCastlePick === true || context.strictCastlePick === false) {
        payload.strictCastlePick = context.strictCastlePick;
    }
    if (screenshotUrl) {
        payload.screenshotUrl = screenshotUrl;
    }
    if (context.userAgent) {
        payload.userAgent = context.userAgent;
    }

    return payload;
};

/**
 * @param {string} reportId
 * @param {object} report
 */
export const formatPilotBugReportClipboard = (reportId, report) => {
    const lines = [
        `Pilot bug report ${reportId}`,
        `Status: ${report.status || 'new'}`,
        `Created: ${report.createdAt ? new Date(report.createdAt).toISOString() : 'n/a'}`,
        `Route: ${report.route || 'n/a'}`,
        report.reporterUid ? `Reporter UID: ${report.reporterUid}` : null,
        report.tournamentId ? `Tournament: ${report.tournamentId}` : null,
        report.matchId ? `Match: ${report.matchId}` : null,
        report.mode ? `Mode: ${report.mode}` : null,
        report.strictCastlePick != null ? `strictCastlePick: ${report.strictCastlePick}` : null,
        report.screenshotUrl ? `Screenshot: ${report.screenshotUrl}` : null,
        report.userAgent ? `User-Agent: ${report.userAgent}` : null,
        '',
        report.message || ''
    ].filter((line) => line !== null);

    return lines.join('\n');
};

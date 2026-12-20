import { FIREBASE_FUNCTIONS_BASE } from '../config/firebase';
import { buildPilotBugSummary, formatPilotBugContextBlock, validatePilotBugReportForm } from '../utils/pilotBugReport';

const REPORT_BUG_URL = `${FIREBASE_FUNCTIONS_BASE}/reportBug`;

const getScreenSize = () => {
    if (typeof window === 'undefined') {
        return '';
    }
    return `${window.screen.width}x${window.screen.height}`;
};

export async function submitPilotBugReport({
    description,
    screenshotUrl = '',
    context = {},
    reporterNickname,
    reporterUid
}) {
    const validation = validatePilotBugReportForm({ description, screenshotUrl });
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const contextBlock = formatPilotBugContextBlock(context);
    const fullDescription = validation.screenshotUrl
        ? `${validation.description}\n\nScreenshot: ${validation.screenshotUrl}\n\n---\n${contextBlock}`
        : `${validation.description}\n\n---\n${contextBlock}`;

    return submitBugReport({
        summary: buildPilotBugSummary(validation.description),
        description: fullDescription.slice(0, 4000),
        steps: '',
        pageUrl: context.href || '',
        userAgent: context.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        screenSize: getScreenSize(),
        reporterNickname,
        reporterUid,
        severity: 'normal',
        source: 'pilot_hota',
        tournamentId: context.tournamentId || null,
        matchId: context.matchId || null,
        viewMode: context.viewMode || null,
        strictCastlePick: context.strictCastlePick,
        screenshotUrl: validation.screenshotUrl || null,
        pageHash: context.hash || null,
        clientTimestamp: context.timestamp || null
    });
}

export async function submitBugReport(payload) {
    const response = await fetch(REPORT_BUG_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: payload })
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
        const message = body?.error?.message || 'Failed to submit bug report';
        throw new Error(message);
    }

    return body.result || body;
}

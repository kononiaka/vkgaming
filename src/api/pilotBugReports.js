import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch, getFirebaseUid } from './authFetch';
import {
    buildPilotBugReportPayload,
    PILOT_BUG_REPORT_STATUSES,
    validatePilotBugReportForm
} from '../utils/pilotBugReport';

const pilotBugReportsUrl = () => `${FIREBASE_DATABASE_URL}/pilotBugReports.json`;

const parseRtdbError = async (response) => {
    const body = await response.json().catch(() => ({}));
    const message = body?.error || body?.message;
    if (typeof message === 'string' && message.length > 0) {
        return message;
    }
    return `Request failed (${response.status})`;
};

/**
 * Authenticated write to `pilotBugReports` (RTDB rules enforce shape + reporterUid).
 */
export async function submitPilotBugReport({ description, screenshotUrl = '', context }) {
    const reporterUid = getFirebaseUid();
    if (!reporterUid) {
        throw new Error('Sign in with Twitch to report pilot bugs.');
    }

    const validation = validatePilotBugReportForm({ description, screenshotUrl });
    if (!validation.ok) {
        throw new Error(validation.message);
    }

    const payload = buildPilotBugReportPayload({
        message: validation.description,
        screenshotUrl: validation.screenshotUrl,
        context,
        reporterUid
    });

    const response = await authFetch(pilotBugReportsUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        throw new Error(await parseRtdbError(response));
    }

    const body = await response.json();
    return { reportId: body.name };
}

/** @returns {Promise<Record<string, object>>} */
export async function fetchPilotBugReportsForAdmin() {
    const response = await authFetch(pilotBugReportsUrl());
    if (!response.ok) {
        throw new Error(await parseRtdbError(response));
    }
    return (await response.json()) || {};
}

/**
 * @param {string} reportId
 * @param {object} report
 * @param {'new' | 'triaged' | 'fixed' | 'wontfix'} status
 */
export async function updatePilotBugReportStatus(reportId, report, status) {
    if (!PILOT_BUG_REPORT_STATUSES.includes(status)) {
        throw new Error('Invalid status');
    }

    const response = await authFetch(`${FIREBASE_DATABASE_URL}/pilotBugReports/${encodeURIComponent(reportId)}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...report, status })
    });

    if (!response.ok) {
        throw new Error(await parseRtdbError(response));
    }

    return { reportId, status };
}
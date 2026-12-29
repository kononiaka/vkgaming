import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch } from '../api/authFetch';

export const MATCH_SCHEDULE_STATUSES = {
    UNSCHEDULED: 'unscheduled',
    PROPOSED: 'proposed',
    CONFIRMED: 'confirmed'
};

export const buildMatchScheduleId = (tournamentId, stageIndex, pairIndex) =>
    `${String(tournamentId)}__${stageIndex}__${pairIndex}`;

export const parseMatchScheduleId = (matchScheduleId) => {
    const parts = String(matchScheduleId || '').split('__');
    if (parts.length !== 3) {
        return null;
    }
    const stageIndex = Number(parts[1]);
    const pairIndex = Number(parts[2]);
    if (!Number.isFinite(stageIndex) || !Number.isFinite(pairIndex)) {
        return null;
    }
    return { tournamentId: parts[0], stageIndex, pairIndex };
};

export const resolveRegisteredUidForNickname = (tournament, nickname) => {
    const normalized = String(nickname || '').trim();
    if (!normalized || !tournament?.players) {
        return null;
    }
    const entry = Object.values(tournament.players).find((player) => player?.name === normalized);
    return entry?.registeredUid || null;
};

export const buildParticipantUidMap = (tournament, team1, team2) => {
    const uid1 = resolveRegisteredUidForNickname(tournament, team1);
    const uid2 = resolveRegisteredUidForNickname(tournament, team2);
    const map = {};
    if (uid1) {
        map[uid1] = true;
    }
    if (uid2) {
        map[uid2] = true;
    }
    return map;
};

export const normalizeMatchScheduleRecord = (raw) => {
    if (!raw || typeof raw !== 'object') {
        return {
            status: MATCH_SCHEDULE_STATUSES.UNSCHEDULED,
            proposedAt: null,
            proposedBy: null,
            confirmedAt: null,
            updatedAt: null
        };
    }

    const status =
        raw.status === MATCH_SCHEDULE_STATUSES.PROPOSED || raw.status === MATCH_SCHEDULE_STATUSES.CONFIRMED
            ? raw.status
            : MATCH_SCHEDULE_STATUSES.UNSCHEDULED;

    return {
        status,
        proposedAt: raw.proposedAt || null,
        proposedBy: raw.proposedBy || null,
        confirmedAt: raw.confirmedAt || null,
        updatedAt: raw.updatedAt || null
    };
};

export const fetchMatchSchedules = async (firebaseUrl = FIREBASE_DATABASE_URL) => {
    const response = await fetch(`${firebaseUrl}/matchSchedules.json`);
    if (!response.ok) {
        return {};
    }
    const data = await response.json();
    return data && typeof data === 'object' ? data : {};
};

const bracketPairBasePath = (tournamentId, stageIndex, pairIndex) =>
    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs/${stageIndex}/${pairIndex}`;

const writeScheduleDoc = async (matchScheduleId, payload) => {
    const response = await authFetch(`${FIREBASE_DATABASE_URL}/matchSchedules/${matchScheduleId}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!response.ok) {
        throw new Error('Failed to update match schedule');
    }
};

const syncBracketScheduledAt = async ({ tournamentId, stageIndex, pairIndex, scheduledAt, scheduledBy }) => {
    const base = bracketPairBasePath(tournamentId, stageIndex, pairIndex);
    if (scheduledAt) {
        const atRes = await authFetch(`${base}/scheduledAt.json`, {
            method: 'PUT',
            body: JSON.stringify(scheduledAt)
        });
        const byRes = await authFetch(`${base}/scheduledBy.json`, {
            method: 'PUT',
            body: JSON.stringify(scheduledBy || null)
        });
        if (!atRes.ok || !byRes.ok) {
            throw new Error('Failed to sync bracket schedule');
        }
        return;
    }

    await authFetch(`${base}/scheduledAt.json`, { method: 'DELETE' });
    await authFetch(`${base}/scheduledBy.json`, { method: 'DELETE' });
};

export const proposeMatchTime = async ({
    matchScheduleId,
    tournamentId,
    stageIndex,
    pairIndex,
    proposedAtIso,
    actorUid,
    participantUids,
    actorNickname
}) => {
    if (!matchScheduleId || !proposedAtIso || !actorUid) {
        throw new Error('Missing schedule proposal fields');
    }

    const now = new Date().toISOString();
    await writeScheduleDoc(matchScheduleId, {
        status: MATCH_SCHEDULE_STATUSES.PROPOSED,
        proposedAt: proposedAtIso,
        proposedBy: actorUid,
        confirmedAt: null,
        updatedAt: now,
        participantUids: participantUids || {}
    });
    await syncBracketScheduledAt({
        tournamentId,
        stageIndex,
        pairIndex,
        scheduledAt: null,
        scheduledBy: null
    });
    return { proposedAt: proposedAtIso, proposedBy: actorUid, actorNickname };
};

export const confirmProposedMatchTime = async ({
    matchScheduleId,
    tournamentId,
    stageIndex,
    pairIndex,
    schedule,
    actorNickname
}) => {
    const normalized = normalizeMatchScheduleRecord(schedule);
    if (normalized.status !== MATCH_SCHEDULE_STATUSES.PROPOSED || !normalized.proposedAt) {
        throw new Error('No proposal to confirm');
    }

    const now = new Date().toISOString();
    await writeScheduleDoc(matchScheduleId, {
        status: MATCH_SCHEDULE_STATUSES.CONFIRMED,
        confirmedAt: normalized.proposedAt,
        updatedAt: now
    });
    await syncBracketScheduledAt({
        tournamentId,
        stageIndex,
        pairIndex,
        scheduledAt: normalized.proposedAt,
        scheduledBy: actorNickname || null
    });
};

export const withdrawMatchProposal = async ({ matchScheduleId, tournamentId, stageIndex, pairIndex }) => {
    const now = new Date().toISOString();
    await writeScheduleDoc(matchScheduleId, {
        status: MATCH_SCHEDULE_STATUSES.UNSCHEDULED,
        proposedAt: null,
        proposedBy: null,
        confirmedAt: null,
        updatedAt: now
    });
    await syncBracketScheduledAt({
        tournamentId,
        stageIndex,
        pairIndex,
        scheduledAt: null,
        scheduledBy: null
    });
};
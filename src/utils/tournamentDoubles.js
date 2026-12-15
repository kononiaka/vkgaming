import { lookForUserId } from '../api/api';

export const TEAM_FORMAT_1V1 = '1v1';
export const TEAM_FORMAT_2V2 = '2v2';

export const normalizeTeamFormat = (raw) => (raw === TEAM_FORMAT_2V2 ? TEAM_FORMAT_2V2 : TEAM_FORMAT_1V1);

export const isDoublesTournament = (tournament) =>
    normalizeTeamFormat(tournament?.teamFormat) === TEAM_FORMAT_2V2;

export const getDoublesBracketLabel = (player) => {
    if (!player) {
        return '';
    }
    const teamName = String(player.teamName || '').trim();
    if (teamName) {
        return teamName;
    }
    return String(player.name || '').trim();
};

export const getDoublesMemberNicknames = (player) => {
    if (!player || typeof player !== 'object') {
        return [];
    }
    if (Array.isArray(player.memberNicknames)) {
        return player.memberNicknames.map((n) => String(n || '').trim()).filter(Boolean);
    }
    const captain = String(player.captainNickname || player.name || '').trim();
    const partner = String(player.partnerNickname || '').trim();
    const members = [];
    if (captain) {
        members.push(captain);
    }
    if (partner && partner.toLowerCase() !== captain.toLowerCase()) {
        members.push(partner);
    }
    return members;
};

export const getDoublesPrimaryNickname = (player) => {
    const members = getDoublesMemberNicknames(player);
    return members[0] || String(player?.name || '').trim();
};

export const getDoublesSecondaryNickname = (player) => {
    const members = getDoublesMemberNicknames(player);
    return members[1] || '';
};

export const formatDoublesRosterLine = (player) => {
    const label = getDoublesBracketLabel(player);
    const members = getDoublesMemberNicknames(player);
    if (members.length === 0) {
        return label;
    }
    if (label && !members.every((m) => label.toLowerCase().includes(m.toLowerCase()))) {
        return `${label} (${members.join(' · ')})`;
    }
    return members.join(' · ') || label;
};

export const buildDoublesTeamRegistrationFields = (teamName, partnerNickname, captainNickname) => {
    const normalizedTeam = String(teamName || '').trim();
    const captain = String(captainNickname || '').trim();
    const partner = String(partnerNickname || '').trim();
    const displayName = normalizedTeam || (captain && partner ? `${captain} & ${partner}` : captain || partner);

    return {
        name: displayName,
        teamName: normalizedTeam || displayName,
        captainNickname: captain,
        partnerNickname: partner,
        memberNicknames: [captain, partner].filter(Boolean)
    };
};

/** Confirmed bracket slots are teams in 2v2 mode (still one roster row per team). */
export const doublesBracketSlotCount = (confirmedParticipantCount) => confirmedParticipantCount;

/**
 * Apply win/loss to each human member when a doubles team name is not a site nickname.
 * @param {object} options - authFetch, firebase base url, lookForUserIdFn
 */
export const applyDoublesTeamMemberStats = async (
    tournament,
    winnerBracketName,
    loserBracketName,
    playersObj,
    { lookForUserIdFn = lookForUserId, authFetch, databaseUrl } = {}
) => {
    if (!isDoublesTournament(tournament) || !authFetch || !databaseUrl) {
        return { ok: false, skipped: true };
    }

    const winnerEntry = Object.values(playersObj || {}).find((p) => p?.name === winnerBracketName);
    const loserEntry = Object.values(playersObj || {}).find((p) => p?.name === loserBracketName);
    const winnerMembers = getDoublesMemberNicknames(winnerEntry);
    const loserMembers = getDoublesMemberNicknames(loserEntry);

    const allMembers = [...winnerMembers, ...loserMembers];
    if (allMembers.length === 0) {
        return { ok: false, skipped: true };
    }

    for (const nickname of winnerMembers) {
        const uid = await lookForUserIdFn(nickname);
        if (!uid) {
            continue;
        }
        const res = await authFetch(`${databaseUrl}/users/${uid}/games/heroes3.json`);
        if (!res.ok) {
            continue;
        }
        const stats = (await res.json()) || { total: 0, win: 0, lose: 0 };
        const next = {
            total: (stats.total || 0) + 1,
            win: (stats.win ?? (stats.total || 0) - (stats.lose || 0)) + 1,
            lose: stats.lose || 0
        };
        await authFetch(`${databaseUrl}/users/${uid}/games/heroes3.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(next)
        });
    }

    for (const nickname of loserMembers) {
        const uid = await lookForUserIdFn(nickname);
        if (!uid) {
            continue;
        }
        const res = await authFetch(`${databaseUrl}/users/${uid}/games/heroes3.json`);
        if (!res.ok) {
            continue;
        }
        const stats = (await res.json()) || { total: 0, win: 0, lose: 0 };
        const winBase = stats.win ?? (stats.total || 0) - (stats.lose || 0);
        const next = {
            total: (stats.total || 0) + 1,
            win: winBase,
            lose: (stats.lose || 0) + 1
        };
        await authFetch(`${databaseUrl}/users/${uid}/games/heroes3.json`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(next)
        });
    }

    return { ok: true };
};
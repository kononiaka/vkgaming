const PLACEHOLDER_NAMES = new Set(['', 'tbd', 'bye', 'null']);

export const isBountyModeEnabled = (tournament) => tournament?.bountyMode === true;

export const findParticipantByBracketName = (playersObj, bracketName) => {
    const target = String(bracketName || '').trim();
    if (!target || PLACEHOLDER_NAMES.has(target.toLowerCase())) {
        return null;
    }
    const players = playersObj && typeof playersObj === 'object' ? playersObj : {};
    return (
        Object.values(players).find((player) => player && String(player.name || '').trim() === target) || null
    );
};

export const isBossParticipant = (player) => Boolean(player?.isBossTarget || player?.bossTarget);

export const getBossBountyLabel = (player) => {
    const label = String(player?.bountyLabel || '').trim();
    if (label) {
        return label;
    }
    return 'Boss Target';
};

export const resolveBracketSideBoss = (playersObj, bracketName) => {
    const entry = findParticipantByBracketName(playersObj, bracketName);
    if (!isBossParticipant(entry)) {
        return null;
    }
    return {
        name: String(bracketName || '').trim(),
        label: getBossBountyLabel(entry)
    };
};

/**
 * When a boss loses an elimination match, record bounty claim metadata on the pair.
 * @returns {Record<string, unknown>} Fields to merge onto the bracket pair (may be empty).
 */
export const applyBountyClaimOnMatchFinish = (tournament, pair, playersObj) => {
    if (!isBountyModeEnabled(tournament) || !pair?.winner || pair.winner === 'draw') {
        return {};
    }

    const winnerName = String(pair.winner || '').trim();
    const loserName = winnerName === pair.team1 ? pair.team2 : pair.team1;
    if (!winnerName || !loserName) {
        return {};
    }

    const loserEntry = findParticipantByBracketName(playersObj, loserName);
    if (!isBossParticipant(loserEntry)) {
        return {};
    }

    const winnerEntry = findParticipantByBracketName(playersObj, winnerName);
    const bountyClaimedBy =
        winnerEntry?.siteUserId ||
        winnerEntry?.registeredUid ||
        winnerEntry?.name ||
        winnerName;

    return {
        bountyClaimed: true,
        bountyClaimedBy,
        bountyClaimedFrom: loserName,
        bountyClaimLabel: getBossBountyLabel(loserEntry)
    };
};

export const bracketSideClaimedBounty = (pair, bracketName) => {
    if (!pair?.bountyClaimed || !pair?.bountyClaimedBy) {
        return false;
    }
    const winnerName = String(pair.winner || '').trim();
    return winnerName && winnerName === String(bracketName || '').trim();
};
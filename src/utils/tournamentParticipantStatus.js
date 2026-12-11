export const PARTICIPANT_STATUS = {
    PENDING: 'pending',
    CONFIRMED: 'confirmed'
};

/** Legacy roster entries without `status` count as confirmed. */
export const getEffectiveParticipantStatus = (player) => {
    const status = player?.status;
    if (status === PARTICIPANT_STATUS.PENDING || status === PARTICIPANT_STATUS.CONFIRMED) {
        return status;
    }
    return PARTICIPANT_STATUS.CONFIRMED;
};

export const tournamentRequiresHostConfirmation = (tournament) => {
    if (!tournament || typeof tournament !== 'object') {
        return false;
    }
    const matcherinoUrl = String(tournament.matcherinoUrl || '').trim();
    if (matcherinoUrl) {
        return true;
    }
    return tournament.requireHostConfirmation === true;
};

export const resolveInitialParticipantStatus = (tournament, options = {}) => {
    const { privilegedRegistration = false } = options;
    if (privilegedRegistration || !tournamentRequiresHostConfirmation(tournament)) {
        return PARTICIPANT_STATUS.CONFIRMED;
    }
    return PARTICIPANT_STATUS.PENDING;
};

export const buildParticipantRegistrationFields = (tournament, options = {}) => ({
    status: resolveInitialParticipantStatus(tournament, options),
    registeredAt: new Date().toISOString()
});

/** Named roster slot (excludes empty / TBD / BYE placeholders). */
export const isNamedTournamentParticipant = (player) => {
    const name = player?.name?.trim();
    return Boolean(name && name !== 'TBD' && name !== 'BYE');
};

/** Only confirmed (or legacy missing status) players seed brackets. */
export const isConfirmedBracketParticipant = (player) =>
    isNamedTournamentParticipant(player) &&
    getEffectiveParticipantStatus(player) === PARTICIPANT_STATUS.CONFIRMED;

export const getConfirmedBracketParticipants = (playersObj) => {
    const source = playersObj && typeof playersObj === 'object' ? playersObj : {};
    return Object.values(source).filter(isConfirmedBracketParticipant);
};

export const getConfirmedBracketParticipantsObject = (playersObj) => {
    const source = playersObj && typeof playersObj === 'object' ? playersObj : {};
    return Object.fromEntries(
        Object.entries(source).filter(([, player]) => isConfirmedBracketParticipant(player))
    );
};

export const countConfirmedBracketParticipants = (playersObj) =>
    getConfirmedBracketParticipants(playersObj).length;

export const countPendingBracketParticipants = (playersObj) => {
    const source = playersObj && typeof playersObj === 'object' ? playersObj : {};
    return Object.values(source).filter(
        (player) =>
            isNamedTournamentParticipant(player) &&
            getEffectiveParticipantStatus(player) === PARTICIPANT_STATUS.PENDING
    ).length;
};

export const getNamedTournamentParticipantEntries = (playersObj) => {
    const source = playersObj && typeof playersObj === 'object' ? playersObj : {};
    return Object.entries(source).filter(([, player]) => isNamedTournamentParticipant(player));
};

export const sortPendingParticipantsByRegisteredAt = (entries) =>
    [...entries].sort(([, playerA], [, playerB]) => {
        const aMs = playerA?.registeredAt ? new Date(playerA.registeredAt).getTime() : Number.POSITIVE_INFINITY;
        const bMs = playerB?.registeredAt ? new Date(playerB.registeredAt).getTime() : Number.POSITIVE_INFINITY;
        if (aMs !== bMs) {
            return aMs - bMs;
        }
        return String(playerA?.name || '').localeCompare(String(playerB?.name || ''));
    });

export const sortConfirmedParticipantsForDisplay = (entries) =>
    [...entries].sort(
        ([, playerA], [, playerB]) =>
            (Number(playerB?.stars) || 0) - (Number(playerA?.stars) || 0) ||
            String(playerA?.name || '').localeCompare(String(playerB?.name || ''))
    );

export const partitionTournamentRosterEntries = (playersObj) => {
    const named = getNamedTournamentParticipantEntries(playersObj);
    const confirmed = [];
    const pending = [];

    for (const entry of named) {
        const [, player] = entry;
        if (getEffectiveParticipantStatus(player) === PARTICIPANT_STATUS.PENDING) {
            pending.push(entry);
        } else {
            confirmed.push(entry);
        }
    }

    return {
        confirmed: sortConfirmedParticipantsForDisplay(confirmed),
        pending: sortPendingParticipantsByRegisteredAt(pending)
    };
};

export const findTournamentParticipantEntryByNickname = (playersObj, nickname) => {
    const normalized = String(nickname || '')
        .trim()
        .toLowerCase();
    if (!normalized) {
        return null;
    }

    for (const entry of getNamedTournamentParticipantEntries(playersObj)) {
        const [, player] = entry;
        if (
            String(player?.name || '')
                .trim()
                .toLowerCase() === normalized
        ) {
            return { playerKey: entry[0], player };
        }
    }

    return null;
};

export const WAITLIST_PLAYER_NOTICE =
    'Your registration is currently on the Waitlist (Pending). For crowdfunded cups, bracket slot priority is given to players who support the tournament prize pool on Matcherino ($10+) with their in-game nickname in the message. Unconfirmed spots are released 1 hour before start.';

export const WAITLIST_HOST_NOTE =
    'Confirm players into the bracket once you verify their Matcherino prize pool contribution or for invited guests.';
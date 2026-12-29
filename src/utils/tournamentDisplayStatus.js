export const isTournamentFinishedStatus = (status) => String(status || '').includes('Finished');

export const getTournamentStartMs = (tournament) => {
    const raw = tournament?.date;
    if (!raw) {
        return null;
    }
    const ms = new Date(raw).getTime();
    return Number.isNaN(ms) ? null : ms;
};

/** Display/status helper — returns stored RTDB status (no date-based overrides). */
export const getEffectiveTournamentStatus = (tournament) => tournament?.status;

export const isArchivedTournament = (tournament) => isTournamentFinishedStatus(getEffectiveTournamentStatus(tournament));

export const isActiveOrUpcomingTournament = (tournament) => !isArchivedTournament(tournament);

export const getTournamentArchiveYear = (tournament) => {
    const startMs = getTournamentStartMs(tournament);
    if (startMs == null) {
        return null;
    }
    return new Date(startMs).getFullYear();
};
/** Display suffix for roster/bracket names on admin “demo” cups (smoke / staging). */
export const DEMO_PLAYER_NAME_SUFFIX = ' (demo)';

export const DEMO_VIEW_MODE_STORAGE_KEY = 'konoplay_admin_demo_view_mode';
export const DEMO_VIEW_MODES = Object.freeze({
    LIVE: 'live',
    DEMO: 'demo'
});

/** Legacy smoke cups (before `isDemoCup` flag). */
export const KNOWN_DEMO_TOURNAMENT_NAMES = Object.freeze(['pre-release tournament', 'matcherino test cup']);

const DEMO_SUFFIX_RE = /\s*\(demo\)\s*$/i;

const normalizeTournamentTitle = (name) =>
    String(name || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

export const isKnownDemoTournamentName = (name) => {
    const normalized = normalizeTournamentTitle(name);
    if (!normalized) {
        return false;
    }
    return KNOWN_DEMO_TOURNAMENT_NAMES.some((candidate) => normalized === candidate);
};

export const hasDemoPlayerNameSuffix = (name) => {
    const raw = String(name || '').trim();
    return raw.length > 0 && DEMO_SUFFIX_RE.test(raw);
};

/** Append demo suffix once; empty input stays empty. */
export const withDemoPlayerSuffix = (name) => {
    const raw = String(name || '').trim();
    if (!raw || hasDemoPlayerNameSuffix(raw)) {
        return raw;
    }
    return `${raw}${DEMO_PLAYER_NAME_SUFFIX}`;
};

export const stripDemoPlayerSuffix = (name) => {
    const raw = String(name || '').trim();
    if (!raw) {
        return '';
    }
    return raw.replace(DEMO_SUFFIX_RE, '').trim();
};

export const isDemoCup = (tournament) => tournament?.isDemoCup === true;

export const isDemoPlayerName = (name) => hasDemoPlayerNameSuffix(name);

const collectTournamentParticipantNames = (tournament) => {
    const names = [];
    const players = tournament?.players;
    if (players && typeof players === 'object') {
        Object.values(players).forEach((player) => {
            const name = player?.name || player?.nickname;
            if (name) {
                names.push(name);
            }
        });
    }
    const winners = tournament?.winners;
    if (winners && typeof winners === 'object') {
        Object.values(winners).forEach((winner) => {
            if (typeof winner === 'string') {
                names.push(winner);
            } else if (winner?.name) {
                names.push(winner.name);
            }
        });
    }
    return names;
};

/** Smoke / staging cups that used `(demo)` roster or podium names. */
export const tournamentHasDemoParticipants = (tournament) =>
    collectTournamentParticipantNames(tournament).some((name) => isDemoPlayerName(name));

export const isDemoTournament = (tournament, tournamentId = null) => {
    if (!tournament) {
        return false;
    }
    if (isDemoCup(tournament)) {
        return true;
    }
    if (isKnownDemoTournamentName(tournament.name)) {
        return true;
    }
    if (tournamentId && isKnownDemoTournamentName(tournament.name)) {
        return true;
    }
    if (tournamentHasDemoParticipants(tournament)) {
        return true;
    }
    return false;
};

export const isDemoBracketMatch = ({ tournament, team1, team2 } = {}) => {
    if (isDemoTournament(tournament)) {
        return true;
    }
    if (isDemoPlayerName(team1) || isDemoPlayerName(team2)) {
        return true;
    }
    return false;
};

const matchRecordParticipantNames = (game) => {
    if (!game) {
        return [];
    }
    return [game.opponent1, game.opponent2, game.team1, game.team2].filter(
        (name) => typeof name === 'string' && name.trim()
    );
};

export const isDemoMatchRecord = (game, tournamentsById = {}) => {
    if (!game) {
        return false;
    }

    const tournamentId = game.tournamentId;
    if (tournamentId && isDemoTournament(tournamentsById[tournamentId], tournamentId)) {
        return true;
    }

    if (isKnownDemoTournamentName(game.tournamentName)) {
        return true;
    }

    if (matchRecordParticipantNames(game).some((name) => isDemoPlayerName(name))) {
        return true;
    }

    if (game.tournamentName) {
        const matchByName = Object.values(tournamentsById || {}).some(
            (tournament) =>
                tournament?.name &&
                String(tournament.name).trim() === String(game.tournamentName).trim() &&
                isDemoTournament(tournament)
        );
        if (matchByName) {
            return true;
        }
    }

    return false;
};

export const isDemoGazetteIssue = (issue) => {
    if (!issue) {
        return false;
    }
    if (issue.isDemoIssue === true) {
        return true;
    }
    if (isDemoPlayerName(issue.winnerName) || isDemoPlayerName(issue.loserName)) {
        return true;
    }
    if (/\(demo\)/i.test(issue.headline || '') || /\(demo\)/i.test(issue.body || '')) {
        return true;
    }
    if (isKnownDemoTournamentName(issue.cupName || issue.tournamentName)) {
        return true;
    }
    return false;
};

export const isDemoGazetteEvent = (event) => {
    if (!event) {
        return false;
    }
    if (event.cup) {
        if (isDemoCup(event.cup) || isDemoTournament(event.cup, event.cup.id)) {
            return true;
        }
        if (isKnownDemoTournamentName(event.cup.name)) {
            return true;
        }
    }
    const names = [
        event.winnerName,
        event.loserName,
        event.underdog,
        event.favorite,
        event.finalsWinner,
        event.finalsTeam1,
        event.finalsTeam2,
        event.finalsOpponent
    ];
    if (names.some((name) => isDemoPlayerName(name))) {
        return true;
    }
    return false;
};

export const filterSupporterRowsForLiveAudience = (rows = [], includeDemo) => {
    if (includeDemo) {
        return rows;
    }
    return rows.filter((row) => !isDemoPlayerName(row?.nickname));
};

export const readStoredDemoViewMode = () => {
    if (typeof window === 'undefined') {
        return DEMO_VIEW_MODES.LIVE;
    }
    const stored = String(window.localStorage.getItem(DEMO_VIEW_MODE_STORAGE_KEY) || '')
        .trim()
        .toLowerCase();
    return stored === DEMO_VIEW_MODES.DEMO ? DEMO_VIEW_MODES.DEMO : DEMO_VIEW_MODES.LIVE;
};

/** Roster `name` stored on demo cups should carry the suffix for bracket / gazette display. */
export const resolveDemoCupPlayerDisplayName = (tournament, baseName) => {
    const trimmed = String(baseName || '').trim();
    if (!trimmed || !isDemoCup(tournament)) {
        return trimmed;
    }
    return withDemoPlayerSuffix(trimmed);
};

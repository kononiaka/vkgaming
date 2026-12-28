/** Mirrors src/utils/tournamentDemo.js for Cloud Functions (keep in sync). */

const DEMO_PLAYER_NAME_SUFFIX = ' (demo)';
const DEMO_SUFFIX_RE = /\s*\(demo\)\s*$/i;

const KNOWN_DEMO_TOURNAMENT_NAMES = Object.freeze(['pre-release tournament', 'matcherino test cup']);

const normalizeTournamentTitle = (name) =>
    String(name || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

function isKnownDemoTournamentName(name) {
    const normalized = normalizeTournamentTitle(name);
    if (!normalized) {
        return false;
    }
    return KNOWN_DEMO_TOURNAMENT_NAMES.some((candidate) => normalized === candidate);
}

function isDemoPlayerName(name) {
    const raw = String(name || '').trim();
    return raw.length > 0 && DEMO_SUFFIX_RE.test(raw);
}

function isDemoCup(tournament) {
    return tournament?.isDemoCup === true;
}

function collectTournamentParticipantNames(tournament) {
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
}

function tournamentHasDemoParticipants(tournament) {
    return collectTournamentParticipantNames(tournament).some((name) => isDemoPlayerName(name));
}

function isDemoTournament(tournament, tournamentId = null) {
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
}

module.exports = {
    DEMO_PLAYER_NAME_SUFFIX,
    isDemoTournament,
    isDemoCup,
    isDemoPlayerName
};
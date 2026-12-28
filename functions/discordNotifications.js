const functions = require('firebase-functions');
const admin = require('firebase-admin');

const {
    shouldRouteDiscordAnnounceToDemo,
    isDiscordAnnounceConfigured,
    sendDiscordOnce,
    getDiscordAnnounceConfig,
    tournamentLink,
    matchCenterLink,
    matchPairLink
} = require('./discordAnnounce');
const { useDigestOnlyMode, buildScheduleInstantMessage } = require('./telegramDigest');

const db = admin.database();

const TOURNAMENT_STATUS_EVENTS = new Set([
    'Registration Started',
    'Registration finished!',
    'Started!',
    'Tournament Finished'
]);

async function getTournamentSummary(tournamentId) {
    const snap = await db.ref(`tournaments/heroes3/${tournamentId}`).once('value');
    const data = snap.val() || {};
    return {
        id: tournamentId,
        name: data.name || 'Tournament',
        status: data.status || '',
        date: data.date || '',
        isPublic: data.isPublic !== false,
        isDemoCup: data.isDemoCup === true,
        players: data.players || null,
        winners: data.winners || null
    };
}

async function getPairSummary(tournamentId, stageIdx, pairIdx) {
    const snap = await db
        .ref(`tournaments/heroes3/${tournamentId}/bracket/playoffPairs/${stageIdx}/${pairIdx}`)
        .once('value');
    return snap.val() || {};
}

function routingForTournament(tournament) {
    return { tournament, tournamentId: tournament.id };
}

async function shouldSkipDiscordForTournament(tournament) {
    if (!tournament.isPublic) {
        return true;
    }
    const demo = shouldRouteDiscordAnnounceToDemo(routingForTournament(tournament));
    if (!isDiscordAnnounceConfigured({ demo })) {
        if (demo) {
            console.warn('Discord demo webhook missing — skip (set discord.demo_webhook_url)');
        }
        return true;
    }
    return false;
}

async function postDiscordForTournament(tournament, dedupeKey, text) {
    const demo = shouldRouteDiscordAnnounceToDemo(routingForTournament(tournament));
    return sendDiscordOnce(dedupeKey, text, { demo });
}

function formatSeriesScore(pair) {
    const score1 = Number(pair.score1) || 0;
    const score2 = Number(pair.score2) || 0;
    const type = pair.type === 'bo-5' ? 'BO5' : pair.type === 'bo-3' ? 'BO3' : pair.type === 'bo-2' ? 'BO2' : 'BO1';
    return `${score1}:${score2} (${type})`;
}

function formatLiveMapLabel(pair, gameIdx) {
    if (pair?.type === 'bo-1' || !pair?.type) {
        return 'Map';
    }
    return `Map ${Number(gameIdx) + 1}`;
}

function isGameLive(game) {
    return Boolean(game?.castle1 && game?.castle2 && !game?.castleWinner);
}

function buildTournamentStatusMessage(status, tournament) {
    const { siteUrl } = getDiscordAnnounceConfig();
    const name = tournament.name;
    const link = tournamentLink(siteUrl, tournament.id);
    const live = matchCenterLink(siteUrl);

    switch (status) {
        case 'Registration Started':
            return (
                `📝 **Registration open:** ${name}` +
                (tournament.date ? `\nDate: ${tournament.date}` : '') +
                `\nJoin: ${link}\nLive Arena: ${live}`
            );
        case 'Registration finished!':
            return `🔒 **Registration closed:** ${name}\nBracket: ${link}`;
        case 'Started!':
            return `🏁 **Cup started:** ${name}\nWatch: ${live}\nBracket: ${link}`;
        case 'Tournament Finished':
            return `🏆 **Tournament finished:** ${name}\nResults: ${link}`;
        default:
            return null;
    }
}

function plainScheduleMessage(tournamentName, pair, scheduledAtIso, tournamentId) {
    const { siteUrl } = getDiscordAnnounceConfig();
    const html = buildScheduleInstantMessage(tournamentName, pair, scheduledAtIso, tournamentId, siteUrl);
    return String(html || '')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

exports.notifyDiscordTournamentStatus = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/status')
    .onWrite(async (change, context) => {
        const after = change.after.val();
        const before = change.before.val();

        if (!after || after === before || !TOURNAMENT_STATUS_EVENTS.has(after)) {
            return null;
        }

        const { tournamentId } = context.params;
        const tournament = await getTournamentSummary(tournamentId);
        tournament.id = tournamentId;

        if (await shouldSkipDiscordForTournament(tournament)) {
            return null;
        }

        const text = buildTournamentStatusMessage(after, tournament);
        if (!text) {
            return null;
        }

        await postDiscordForTournament(tournament, `status-${tournamentId}-${after}`, text);
        return null;
    });

exports.notifyDiscordMatchSchedule = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/bracket/playoffPairs/{stageIdx}/{pairIdx}/scheduledAt')
    .onWrite(async (change, context) => {
        const after = change.after.val();
        const before = change.before.val();

        if (!after || after === before || useDigestOnlyMode()) {
            return null;
        }

        const { tournamentId, stageIdx, pairIdx } = context.params;
        const [tournament, pair] = await Promise.all([
            getTournamentSummary(tournamentId),
            getPairSummary(tournamentId, stageIdx, pairIdx)
        ]);
        tournament.id = tournamentId;

        if (await shouldSkipDiscordForTournament(tournament)) {
            return null;
        }

        const text = plainScheduleMessage(tournament.name, pair, after, tournamentId);
        if (!text) {
            return null;
        }

        await postDiscordForTournament(tournament, `schedule-${tournamentId}-${stageIdx}-${pairIdx}-${after}`, text);
        return null;
    });

exports.notifyDiscordMatchLive = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/bracket/playoffPairs/{stageIdx}/{pairIdx}/games/{gameIdx}')
    .onWrite(async (change, context) => {
        const after = change.after.val();
        const before = change.before.val();

        if (!isGameLive(after) || isGameLive(before)) {
            return null;
        }

        const { tournamentId, stageIdx, pairIdx, gameIdx } = context.params;
        const [tournament, pair] = await Promise.all([
            getTournamentSummary(tournamentId),
            getPairSummary(tournamentId, stageIdx, pairIdx)
        ]);
        tournament.id = tournamentId;

        if (await shouldSkipDiscordForTournament(tournament)) {
            return null;
        }

        if (useDigestOnlyMode()) {
            return null;
        }

        const { siteUrl } = getDiscordAnnounceConfig();
        const team1 = pair.team1 || 'TBD';
        const team2 = pair.team2 || 'TBD';
        const mapLabel = formatLiveMapLabel(pair, gameIdx);
        const seriesScore = formatSeriesScore(pair);
        const watchLink = matchPairLink(siteUrl, tournamentId, stageIdx, pairIdx);

        const text =
            `🔴 **Match live** — ${tournament.name}\n` +
            `${team1} vs ${team2} | ${seriesScore}\n` +
            `${mapLabel}: ${after.castle1} vs ${after.castle2}\n` +
            watchLink;

        await postDiscordForTournament(tournament, `live-${tournamentId}-${stageIdx}-${pairIdx}-${gameIdx}`, text);
        return null;
    });

exports.notifyDiscordMatchResult = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/bracket/playoffPairs/{stageIdx}/{pairIdx}/winner')
    .onWrite(async (change, context) => {
        const after = (change.after.val() || '').trim();
        const before = (change.before.val() || '').trim();

        if (!after || after === before) {
            return null;
        }

        const { tournamentId, stageIdx, pairIdx } = context.params;
        const [tournament, pair] = await Promise.all([
            getTournamentSummary(tournamentId),
            getPairSummary(tournamentId, stageIdx, pairIdx)
        ]);
        tournament.id = tournamentId;

        if (await shouldSkipDiscordForTournament(tournament)) {
            return null;
        }

        if (useDigestOnlyMode()) {
            return null;
        }

        const { siteUrl } = getDiscordAnnounceConfig();
        const team1 = pair.team1 || 'TBD';
        const team2 = pair.team2 || 'TBD';
        const seriesScore = formatSeriesScore(pair);
        const stageLabel = pair.stage || `Stage ${Number(stageIdx) + 1}`;
        const link = tournamentLink(siteUrl, tournamentId);

        const text =
            `✅ **Match result** — ${tournament.name} (${stageLabel})\n` +
            `${team1} vs ${team2} | ${seriesScore}\n` +
            `Winner: **${after}**\n` +
            link;

        await postDiscordForTournament(tournament, `result-${tournamentId}-${stageIdx}-${pairIdx}-${after}`, text);
        return null;
    });
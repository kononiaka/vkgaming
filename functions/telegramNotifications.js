const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { getTelegramConfigRaw } = require('./runtimeConfig');

const {
    isTelegramConfigured,
    sendTelegramMessage,
    editTelegramChannelMessage,
    escapeHtml,
    formatSchedule,
    formatTournamentDateRu,
    tournamentLink,
    matchCenterLink,
    matchPairLink,
    getTelegramConfig,
    useDigestOnlyMode,
    appendTelegramHashtags,
    inlineUrlKeyboard
} = require('./telegram');

const {
    notifyLinkedUsersForPair,
    notifyUserDirect,
    buildCommentatorAssignedMessage
} = require('./telegramUserNotifications');

const {
    MORNING_DIGEST_HOUR,
    getKyivDateKey,
    isSameKyivDay,
    isAfterKyivTime,
    collectTodayScheduledMatches,
    buildDailyDigestMessage,
    buildScheduleInstantMessage,
    buildScheduleProposalMessage
} = require('./telegramDigest');

const db = admin.database();

const NOTIFY_STATUSES = new Set(['Registration Started', 'Registration finished!', 'Tournament Finished']);

const DEDUPE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_FUNCTIONS_BASE = 'https://us-central1-test-prod-app-81915.cloudfunctions.net';

function getFunctionsBaseUrl() {
    const cfg = getTelegramConfigRaw();
    const configured = String(cfg.functions_base_url || '')
        .trim()
        .replace(/\/$/, '');
    return configured || DEFAULT_FUNCTIONS_BASE;
}

function buildMatchCardPhotoUrl(params = {}) {
    const type = String(params.type || 'result');
    const search = new URLSearchParams({ type });

    if (params.tournamentId) {
        search.set('tournamentId', String(params.tournamentId));
    }
    if (params.stageIdx != null && params.stageIdx !== '') {
        search.set('stageIdx', String(params.stageIdx));
    }
    if (params.pairIdx != null && params.pairIdx !== '') {
        search.set('pairIdx', String(params.pairIdx));
    }
    if (params.gameIdx != null && params.gameIdx !== '') {
        search.set('gameIdx', String(params.gameIdx));
    }
    if (params.status) {
        search.set('status', String(params.status));
    }
    if (params.slot) {
        search.set('slot', String(params.slot));
    }
    if (params.dateKey) {
        search.set('dateKey', String(params.dateKey));
    }

    return `${getFunctionsBaseUrl()}/telegramMatchCard?${search.toString()}`;
}

function channelAnnouncementOptions(options = {}) {
    const { announcementImageUrl } = getTelegramConfig();
    const photoUrl = options.photoUrl || announcementImageUrl || '';
    const routing = options.routing || null;
    return {
        ...options,
        ...(routing ? { routing } : {}),
        ...(photoUrl ? { photoUrl } : {})
    };
}

async function getTournamentSummary(tournamentId) {
    const snap = await db.ref(`tournaments/heroes3/${tournamentId}`).once('value');
    const data = snap.val() || {};
    return {
        id: tournamentId,
        name: data.name || 'Турнир',
        status: data.status || '',
        date: data.date || '',
        isPublic: data.isPublic !== false,
        isDemoCup: data.isDemoCup === true,
        players: data.players || null,
        winners: data.winners || null
    };
}

function tournamentRoutingPayload(tournament) {
    return {
        tournamentId: tournament.id,
        tournament: {
            name: tournament.name,
            isDemoCup: tournament.isDemoCup,
            players: tournament.players,
            winners: tournament.winners
        }
    };
}

function tournamentStatusHashtags(status) {
    switch (status) {
        case 'Registration Started':
            return ['tournament', 'registration'];
        case 'Registration finished!':
            return ['tournament'];
        case 'Tournament Finished':
            return ['tournament', 'results'];
        default:
            return [];
    }
}

function tournamentStatusReplyMarkup(status, tournamentLinkUrl) {
    if (status === 'Registration Started') {
        return inlineUrlKeyboard([{ text: 'Регистрация / Join', url: tournamentLinkUrl }]);
    }
    if (status === 'Tournament Finished') {
        return inlineUrlKeyboard([{ text: 'Сетка и результаты / Results', url: tournamentLinkUrl }]);
    }
    return null;
}

async function getPairSummary(tournamentId, stageIdx, pairIdx) {
    const snap = await db
        .ref(`tournaments/heroes3/${tournamentId}/bracket/playoffPairs/${stageIdx}/${pairIdx}`)
        .once('value');
    return snap.val() || {};
}

function parseMatchScheduleId(matchScheduleId) {
    const parts = String(matchScheduleId || '').split('__');
    if (parts.length !== 3) {
        return null;
    }
    const stageIdx = Number(parts[1]);
    const pairIdx = Number(parts[2]);
    if (!Number.isFinite(stageIdx) || !Number.isFinite(pairIdx)) {
        return null;
    }
    return { tournamentId: parts[0], stageIdx, pairIdx };
}

async function resolveUserNickname(uid) {
    if (!uid) {
        return null;
    }
    const snap = await db.ref(`users/${uid}/enteredNickname`).once('value');
    return snap.val() || null;
}

async function notifyScheduleNegotiationRecipients({
    participantUids,
    actorUid,
    eventType,
    dedupeKey,
    text,
    pair,
    options
}) {
    const uids = Object.keys(participantUids || {}).filter((uid) => uid && uid !== actorUid);
    if (!uids.length) {
        return { sent: 0 };
    }

    let sent = 0;
    await Promise.all(
        uids.map(async (uid) => {
            const result = await notifyUserDirect({
                uid,
                eventType,
                dedupeKey: `${dedupeKey}-${uid}`,
                text,
                pair,
                options
            });
            sent += result.sent || 0;
        })
    );
    return { sent };
}

async function sendOnce(dedupeKey, text, options = {}) {
    if (!isTelegramConfigured()) {
        return null;
    }

    const ref = db.ref(`meta/telegramNotifications/${dedupeKey}`);
    const existing = await ref.once('value');

    if (existing.exists()) {
        const sentAt = existing.val()?.sentAt;
        if (sentAt && Date.now() - new Date(sentAt).getTime() < DEDUPE_TTL_MS) {
            return null;
        }
    }

    const result = await sendTelegramMessage(text, options);
    if (result.ok) {
        await ref.set({
            sentAt: new Date().toISOString(),
            chatId: result.chatId || '',
            messageId: result.messageId ?? null,
            usedPhoto: Boolean(result.usedPhoto)
        });
    }

    return result;
}

async function postDailyDigest(slot) {
    if (!isTelegramConfigured()) {
        return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const dateKey = getKyivDateKey();
    const dedupeKey = `digest-${slot}-${dateKey}`;
    const tournamentsSnap = await db.ref('tournaments/heroes3').once('value');
    const rows = collectTodayScheduledMatches(tournamentsSnap.val(), dateKey);

    if (!rows.length) {
        return { ok: false, skipped: true, reason: 'no_matches' };
    }

    const { siteUrl } = getTelegramConfig();
    const text = buildDailyDigestMessage(rows, slot, siteUrl);
    if (!text) {
        return { ok: false, skipped: true, reason: 'empty_message' };
    }

    const photoUrl = buildMatchCardPhotoUrl({ type: 'digest', slot, dateKey });
    const result = await sendOnce(
        dedupeKey,
        text,
        channelAnnouncementOptions({ parseMode: 'HTML', disablePreview: false, photoUrl })
    );
    return { ok: Boolean(result?.ok), skipped: false, matchCount: rows.length };
}

async function markEveningDigestNeeded(scheduledAtIso) {
    if (!scheduledAtIso) {
        return;
    }

    const dateKey = getKyivDateKey();
    if (!isSameKyivDay(scheduledAtIso, dateKey)) {
        return;
    }

    if (!isAfterKyivTime(MORNING_DIGEST_HOUR)) {
        return;
    }

    await db.ref(`meta/telegramEveningPending/${dateKey}`).set({
        needed: true,
        updatedAt: new Date().toISOString()
    });
}

async function postEveningDigestIfNeeded() {
    const dateKey = getKyivDateKey();
    const pendingSnap = await db.ref(`meta/telegramEveningPending/${dateKey}`).once('value');

    if (!pendingSnap.val()?.needed) {
        return { ok: false, skipped: true, reason: 'not_needed' };
    }

    const result = await postDailyDigest('evening');

    if (result.ok) {
        await db.ref(`meta/telegramEveningPending/${dateKey}`).remove();
    } else if (result.reason === 'no_matches') {
        await db.ref(`meta/telegramEveningPending/${dateKey}`).remove();
    }

    return result;
}

function statusNotificationText(status, tournament) {
    const name = escapeHtml(tournament.name);
    const { siteUrl } = getTelegramConfig();
    const link = tournamentLink(siteUrl, tournament.id || '');
    const home = matchCenterLink(siteUrl);
    let body = null;

    switch (status) {
        case 'Registration Started':
            body =
                `📝 <b>Открыта регистрация</b>\n` +
                `${name}\n` +
                (tournament.date ? `Дата: ${escapeHtml(formatTournamentDateRu(tournament.date))}\n` : '') +
                `\n<a href="${link}">Турнир</a> · <a href="${home}">Матч-центр</a>`;
            break;
        case 'Registration finished!':
            body = `🔒 <b>Регистрация закрыта</b>\n${name}\n\n<a href="${link}">Сетка</a>`;
            break;
        case 'Tournament Finished':
            body = `🏆 <b>Турнир завершён</b>\n${name}\n\n<a href="${link}">Итоги</a>`;
            break;
        default:
            return null;
    }

    return appendTelegramHashtags(body, tournamentStatusHashtags(status));
}

async function postTournamentStatusToTelegram(status, tournament) {
    const routing = tournamentRoutingPayload(tournament);
    const text = statusNotificationText(status, tournament);
    if (!text) {
        return null;
    }

    const { siteUrl } = getTelegramConfig();
    const link = tournamentLink(siteUrl, tournament.id || '');
    const markup = tournamentStatusReplyMarkup(status, link);
    const messageOptions = channelAnnouncementOptions({
        parseMode: 'HTML',
        routing,
        replyMarkup: markup,
        photoUrl: buildMatchCardPhotoUrl({
            type: 'status',
            tournamentId: tournament.id,
            status
        })
    });

    if (status === 'Registration Started') {
        const dedupeKey = `status-${tournament.id}-${status}`;
        const result = await sendOnce(dedupeKey, text, messageOptions);
        if (result?.ok && result.messageId != null) {
            await db.ref(`meta/telegramTournamentPosts/${tournament.id}`).set({
                chatId: result.chatId,
                messageId: result.messageId,
                usedPhoto: Boolean(result.usedPhoto),
                status,
                updatedAt: new Date().toISOString()
            });
        }
        return result;
    }

    if (status === 'Tournament Finished') {
        const postSnap = await db.ref(`meta/telegramTournamentPosts/${tournament.id}`).once('value');
        const post = postSnap.val();
        if (post?.chatId && post.messageId != null) {
            const editResult = await editTelegramChannelMessage(post.chatId, post.messageId, text, {
                parseMode: 'HTML',
                replyMarkup: markup,
                usedPhoto: Boolean(post.usedPhoto),
                disablePreview: false
            });
            if (editResult.ok) {
                await db.ref(`meta/telegramTournamentPosts/${tournament.id}`).update({
                    status,
                    updatedAt: new Date().toISOString()
                });
                await db.ref(`meta/telegramNotifications/status-${tournament.id}-Tournament Finished`).set({
                    sentAt: new Date().toISOString(),
                    edited: true
                });
            }
            return editResult;
        }
    }

    return sendOnce(`status-${tournament.id}-${status}`, text, messageOptions);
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

exports.notifyTelegramTournamentStatus = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/status')
    .onWrite(async (change, context) => {
        const after = change.after.val();
        const before = change.before.val();

        if (!after || after === before || !NOTIFY_STATUSES.has(after)) {
            return null;
        }

        const { tournamentId } = context.params;
        const tournament = await getTournamentSummary(tournamentId);
        tournament.id = tournamentId;

        if (!tournament.isPublic) {
            return null;
        }

        await postTournamentStatusToTelegram(after, tournament);
        return null;
    });

exports.notifyTelegramMatchSchedule = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/bracket/playoffPairs/{stageIdx}/{pairIdx}/scheduledAt')
    .onWrite(async (change, context) => {
        const after = change.after.val();
        const before = change.before.val();

        if (!after || after === before) {
            return null;
        }

        const { tournamentId, stageIdx, pairIdx } = context.params;
        const [tournament, pair] = await Promise.all([
            getTournamentSummary(tournamentId),
            getPairSummary(tournamentId, stageIdx, pairIdx)
        ]);

        const { siteUrl } = getTelegramConfig();
        const text = buildScheduleInstantMessage(tournament.name, pair, after, tournamentId, siteUrl);
        const eventType = before ? 'matchReschedule' : 'matchSchedule';
        const dedupeKey = `schedule-${tournamentId}-${stageIdx}-${pairIdx}-${after}`;

        if (useDigestOnlyMode()) {
            await markEveningDigestNeeded(after);
        } else {
            const photoUrl = buildMatchCardPhotoUrl({
                type: 'schedule',
                tournamentId,
                stageIdx,
                pairIdx
            });
            await sendOnce(
                dedupeKey,
                text,
                channelAnnouncementOptions({
                    parseMode: 'HTML',
                    photoUrl,
                    routing: tournamentRoutingPayload({ ...tournament, id: tournamentId })
                })
            );
        }

        await notifyLinkedUsersForPair({
            eventType,
            dedupeKey,
            text,
            pair,
            options: {
                parseMode: 'HTML',
                photoUrl: buildMatchCardPhotoUrl({
                    type: 'schedule',
                    tournamentId,
                    stageIdx,
                    pairIdx
                })
            }
        });
        return null;
    });

exports.notifyTelegramMatchScheduleProposal = functions.database
    .ref('/matchSchedules/{matchScheduleId}')
    .onWrite(async (change, context) => {
        if (!isTelegramConfigured()) {
            return null;
        }

        const after = change.after.val();
        if (!after || typeof after !== 'object') {
            return null;
        }

        const before = change.before.val() || {};
        const { matchScheduleId } = context.params;
        const parsed = parseMatchScheduleId(matchScheduleId);
        if (!parsed) {
            return null;
        }

        const { tournamentId, stageIdx, pairIdx } = parsed;
        const [tournament, pair] = await Promise.all([
            getTournamentSummary(tournamentId),
            getPairSummary(tournamentId, stageIdx, pairIdx)
        ]);

        if (!tournament.isPublic || tournament.isDemoCup) {
            return null;
        }

        const { siteUrl } = getTelegramConfig();
        const photoUrl = buildMatchCardPhotoUrl({
            type: 'schedule',
            tournamentId,
            stageIdx,
            pairIdx
        });
        const notifyOptions = { parseMode: 'HTML', photoUrl };

        if (after.status === 'proposed' && after.proposedAt && after.proposedBy) {
            const unchangedProposal =
                before.status === 'proposed' &&
                before.proposedAt === after.proposedAt &&
                before.proposedBy === after.proposedBy;
            if (unchangedProposal) {
                return null;
            }

            const proposerNickname = await resolveUserNickname(after.proposedBy);
            const text = buildScheduleProposalMessage({
                tournamentName: tournament.name,
                pair,
                proposedAt: after.proposedAt,
                proposerNickname,
                tournamentId,
                stageIdx,
                pairIdx,
                siteUrl
            });
            const dedupeKey = `proposal-${matchScheduleId}-${after.proposedAt}-${after.proposedBy}`;

            await notifyScheduleNegotiationRecipients({
                participantUids: after.participantUids,
                actorUid: after.proposedBy,
                eventType: 'matchScheduleProposed',
                dedupeKey,
                text,
                pair,
                options: notifyOptions
            });
        }

        return null;
    });

exports.notifyTelegramMatchLive = functions.database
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

        const team1 = escapeHtml(pair.team1 || 'TBD');
        const team2 = escapeHtml(pair.team2 || 'TBD');
        const castle1 = escapeHtml(after.castle1);
        const castle2 = escapeHtml(after.castle2);
        const mapLabel = escapeHtml(formatLiveMapLabel(pair, gameIdx));
        const seriesScore = escapeHtml(formatSeriesScore(pair));
        const watchLink = matchPairLink(getTelegramConfig().siteUrl, tournamentId, stageIdx, pairIdx);

        const text =
            `🔴 <b>Match live</b>\n` +
            `${escapeHtml(tournament.name)}\n\n` +
            `${team1} vs ${team2}\n` +
            `Score: ${seriesScore}\n` +
            `${mapLabel}: ${castle1} vs ${castle2}\n\n` +
            `<a href="${watchLink}">Watch</a>`;

        const dedupeKey = `live-${tournamentId}-${stageIdx}-${pairIdx}-${gameIdx}`;
        const photoUrl = buildMatchCardPhotoUrl({
            type: 'live',
            tournamentId,
            stageIdx,
            pairIdx,
            gameIdx
        });

        if (!useDigestOnlyMode()) {
            await sendOnce(
                dedupeKey,
                text,
                channelAnnouncementOptions({
                    parseMode: 'HTML',
                    photoUrl,
                    routing: tournamentRoutingPayload({ ...tournament, id: tournamentId })
                })
            );
        }

        await notifyLinkedUsersForPair({
            eventType: 'matchLive',
            dedupeKey,
            text,
            pair,
            options: { parseMode: 'HTML', photoUrl }
        });
        return null;
    });

exports.notifyTelegramMatchResult = functions.database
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

        const team1 = escapeHtml(pair.team1 || 'TBD');
        const team2 = escapeHtml(pair.team2 || 'TBD');
        const winner = escapeHtml(after);
        const seriesScore = escapeHtml(formatSeriesScore(pair));
        const stageLabel = escapeHtml(pair.stage || `Stage ${Number(stageIdx) + 1}`);
        const link = tournamentLink(getTelegramConfig().siteUrl, tournamentId);

        const text =
            `✅ <b>Match result</b>\n` +
            `${escapeHtml(tournament.name)} · ${stageLabel}\n\n` +
            `${team1} vs ${team2}\n` +
            `Score: ${seriesScore}\n` +
            `Winner: <b>${winner}</b>\n\n` +
            `<a href="${link}">Bracket</a>`;

        const dedupeKey = `result-${tournamentId}-${stageIdx}-${pairIdx}-${after}`;
        const photoUrl = buildMatchCardPhotoUrl({
            type: 'result',
            tournamentId,
            stageIdx,
            pairIdx
        });

        if (!useDigestOnlyMode()) {
            await sendOnce(
                dedupeKey,
                text,
                channelAnnouncementOptions({
                    parseMode: 'HTML',
                    routing: tournamentRoutingPayload({ ...tournament, id: tournamentId }),
                    ...(photoUrl ? { photoUrl } : {})
                })
            );
        }

        await notifyLinkedUsersForPair({
            eventType: 'matchResult',
            dedupeKey,
            text,
            pair,
            options: { parseMode: 'HTML', photoUrl }
        });
        return null;
    });

exports.notifyTelegramCommentatorApproved = functions.database
    .ref('/tournaments/heroes3/{tournamentId}/commentators/{commentatorUid}')
    .onCreate(async (snap, context) => {
        const { tournamentId, commentatorUid } = context.params;
        const tournament = await getTournamentSummary(tournamentId);
        const { siteUrl } = getTelegramConfig();
        const text = buildCommentatorAssignedMessage(tournament.name, tournamentId, siteUrl);

        await notifyUserDirect({
            uid: commentatorUid,
            eventType: 'commentatorAssigned',
            dedupeKey: `commentator-${tournamentId}-${commentatorUid}`,
            text,
            options: { parseMode: 'HTML' }
        });

        return null;
    });

exports.notifyTelegramMorningDigest = functions.pubsub
    .schedule('every day 09:00')
    .timeZone('Europe/Kyiv')
    .onRun(async () => {
        await postDailyDigest('morning');
        return null;
    });

exports.notifyTelegramEveningDigest = functions.pubsub
    .schedule('every day 18:00')
    .timeZone('Europe/Kyiv')
    .onRun(async () => {
        await postEveningDigestIfNeeded();
        return null;
    });

exports.telegramDigestToday = functions.https.onRequest(async (req, res) => {
    const testSecret = getTelegramConfigRaw().test_secret;
    if (testSecret && req.query.secret !== testSecret) {
        return res.status(403).send('Forbidden');
    }

    const slot = req.query.slot === 'morning' ? 'morning' : 'evening';
    const force = req.query.force === '1';

    if (force) {
        const dateKey = getKyivDateKey();
        await db.ref(`meta/telegramNotifications/digest-${slot}-${dateKey}`).remove();
    }

    if (slot === 'evening' && !force) {
        const pending = (await db.ref(`meta/telegramEveningPending/${getKyivDateKey()}`).once('value')).val();
        if (!pending?.needed) {
            return res.send('Evening digest not needed today (no new match times after 09:00).');
        }
    }

    if (force && slot === 'evening') {
        await db.ref(`meta/telegramEveningPending/${getKyivDateKey()}`).set({ needed: true });
    }

    const result = slot === 'evening' ? await postEveningDigestIfNeeded() : await postDailyDigest('morning');

    if (result.skipped && result.reason === 'no_matches') {
        return res.send('No scheduled matches for today — nothing posted.');
    }
    if (result.skipped && result.reason === 'not_needed') {
        return res.send('Evening digest not needed today (no new match times after 09:00).');
    }
    if (result.skipped && result.reason === 'not_configured') {
        return res.status(500).send('Telegram is not configured.');
    }
    if (!result.ok && result.skipped) {
        return res.send('Digest already sent today (use ?force=1 to resend).');
    }

    return res.send(`Posted ${slot} digest with ${result.matchCount} match(es).`);
});

exports.telegramTest = functions.https.onRequest(async (req, res) => {
    const testSecret = getTelegramConfigRaw().test_secret;
    if (testSecret && req.query.secret !== testSecret) {
        return res.status(403).send('Forbidden');
    }

    if (!isTelegramConfigured()) {
        return res.status(500).send('Telegram is not configured. Set telegram.bot_token and telegram.channel_id.');
    }

    const { channelId, testChatId } = getTelegramConfig();
    const targetLabel = channelId || testChatId || 'chat';
    const result = await sendTelegramMessage(
        appendTelegramHashtags(`✅ konoplay · уведомления подключены (${escapeHtml(targetLabel)}).`, ['release']),
        { parseMode: 'HTML' }
    );

    if (!result.ok) {
        return res.status(500).send('Failed to send test message. Check function logs.');
    }

    return res.send('Test message sent to Telegram channel.');
});

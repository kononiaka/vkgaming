const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { truncateChatMessage } = require('./twitchChatCore');
const { isDemoTournament } = require('./tournamentDemo');

const TWITCH_CHAT_MESSAGES_URL = 'https://api.twitch.tv/helix/chat/messages';
const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const TOKEN_PATH = 'meta/twitchAnnounceTokens';
const SETUP_PATH = 'meta/twitchAnnounceSetup';
const DEMO_TOKEN_PATH = 'meta/twitchAnnounceDemoTokens';
const DEMO_SETUP_PATH = 'meta/twitchAnnounceDemoSetup';

function storagePaths(demo = false) {
    return demo
        ? { setup: DEMO_SETUP_PATH, tokens: DEMO_TOKEN_PATH }
        : { setup: SETUP_PATH, tokens: TOKEN_PATH };
}

function getTwitchAnnounceConfig(demo = false) {
    const twitch = functions.config().twitch || {};
    const telegramSite = functions.config().telegram || {};
    const siteUrl = String(
        twitch.announce_site_url || telegramSite.site_url || process.env.TWITCH_ANNOUNCE_SITE_URL || 'https://konoplay.com'
    )
        .trim()
        .replace(/\/$/, '');

    const prefix = demo ? 'announce_demo_' : 'announce_';
    const envPrefix = demo ? 'TWITCH_ANNOUNCE_DEMO_' : 'TWITCH_ANNOUNCE_';

    return {
        clientId: String(twitch.client_id || process.env.TWITCH_CLIENT_ID || '').trim(),
        clientSecret: String(twitch.client_secret || process.env.TWITCH_CLIENT_SECRET || '').trim(),
        broadcasterId: String(
            twitch[`${prefix}broadcaster_id`] || process.env[`${envPrefix}BROADCASTER_ID`] || ''
        ).trim(),
        senderId: String(
            twitch[`${prefix}sender_id`] ||
                twitch[`${prefix}broadcaster_id`] ||
                process.env[`${envPrefix}SENDER_ID`] ||
                ''
        ).trim(),
        configRefreshToken: String(
            twitch[`${prefix}refresh_token`] || process.env[`${envPrefix}REFRESH_TOKEN`] || ''
        ).trim(),
        enabled: twitch.announce_enabled !== 'false',
        siteUrl,
        demo
    };
}

function shouldRouteTwitchAnnounceToDemo(routing = {}) {
    const twitch = functions.config().twitch || {};
    if (twitch.force_demo_channel === 'true') {
        return true;
    }
    if (process.env.FUNCTIONS_EMULATOR === 'true') {
        return true;
    }
    const notifyEnvironment = String(functions.config().telegram?.notify_environment || 'production').toLowerCase();
    if (notifyEnvironment === 'development' || notifyEnvironment === 'staging') {
        return true;
    }
    const tournament = routing.tournament;
    if (tournament && isDemoTournament(tournament, routing.tournamentId)) {
        return true;
    }
    return false;
}

async function readAnnounceSetup(demo = false) {
    const cfg = getTwitchAnnounceConfig(demo);
    const { setup: setupPath } = storagePaths(demo);
    const setupSnap = await getDb().ref(setupPath).once('value');
    const setup = setupSnap.val() || {};

    return {
        ...cfg,
        broadcasterId: cfg.broadcasterId || String(setup.broadcasterId || '').trim(),
        senderId: cfg.senderId || String(setup.senderId || setup.broadcasterId || '').trim(),
        configRefreshToken: cfg.configRefreshToken || String(setup.refreshToken || '').trim(),
        siteUrl: String(setup.siteUrl || cfg.siteUrl).replace(/\/$/, '')
    };
}

/**
 * Demo cups can target another channel's chat:
 * 1) Full demo OAuth (?mode=demo) — sender posts in that channel, or
 * 2) Only twitch.announce_demo_broadcaster_id / RTDB demo broadcasterId — reuses production
 *    bot token; sender must be a mod on the demo channel (Twitch API rule).
 */
async function resolveTwitchAnnounceRuntime(demo = false) {
    const prod = await readAnnounceSetup(false);
    if (!demo) {
        return prod;
    }

    const demoOnly = await readAnnounceSetup(true);
    const hasDemoCredentials = Boolean(
        demoOnly.configRefreshToken && demoOnly.broadcasterId && demoOnly.senderId
    );
    if (hasDemoCredentials && demoOnly.broadcasterId !== prod.broadcasterId) {
        return demoOnly;
    }
    if (hasDemoCredentials && !prod.configRefreshToken) {
        return demoOnly;
    }

    const demoBroadcaster = demoOnly.broadcasterId;
    if (
        demoBroadcaster &&
        prod.configRefreshToken &&
        prod.senderId &&
        demoBroadcaster !== prod.broadcasterId
    ) {
        return {
            ...prod,
            broadcasterId: demoBroadcaster,
            demo: true,
            sharedProdTokens: true
        };
    }

    return demoOnly;
}

async function isTwitchAnnounceConfigured({ demo = false } = {}) {
    const runtime = await resolveTwitchAnnounceRuntime(demo);
    return Boolean(
        runtime.enabled &&
            runtime.clientId &&
            runtime.clientSecret &&
            runtime.broadcasterId &&
            runtime.senderId &&
            runtime.configRefreshToken
    );
}

function usesSharedProductionTokens(demo, runtime) {
    return Boolean(demo && runtime?.sharedProdTokens);
}

function getDb() {
    return admin.database();
}

async function loadRefreshToken(demo = false) {
    const runtime = await resolveTwitchAnnounceRuntime(demo);
    const tokenDemo = usesSharedProductionTokens(demo, runtime) ? false : demo;
    const { tokens } = storagePaths(tokenDemo);
    const snap = await getDb().ref(tokens).once('value');
    const stored = snap.val() || {};
    return stored.refresh_token || runtime.configRefreshToken || '';
}

async function persistTokens(demo, payload) {
    if (!payload?.refresh_token) {
        return;
    }
    const { tokens } = storagePaths(demo);
    await getDb()
        .ref(tokens)
        .set({
            refresh_token: payload.refresh_token,
            access_token: payload.access_token || '',
            expires_at: payload.expires_at || 0,
            updatedAt: new Date().toISOString()
        });
}

async function getValidChatAccessToken(demo = false) {
    const runtime = await resolveTwitchAnnounceRuntime(demo);
    const refreshToken = await loadRefreshToken(demo);
    if (!runtime.clientId || !runtime.clientSecret || !refreshToken) {
        throw new Error('Twitch chat announce is not configured (missing client or refresh token)');
    }

    const tokenDemo = usesSharedProductionTokens(demo, runtime) ? false : demo;
    const { tokens } = storagePaths(tokenDemo);
    const tokenSnap = await getDb().ref(tokens).once('value');
    const tokenData = tokenSnap.val() || {};

    if (tokenData.access_token && tokenData.expires_at && Date.now() < tokenData.expires_at - 300000) {
        return tokenData.access_token;
    }

    const response = await fetch(TWITCH_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: runtime.clientId,
            client_secret: runtime.clientSecret,
            grant_type: 'refresh_token',
            refresh_token: refreshToken
        }).toString()
    });
    const refreshed = await response.json();
    if (!refreshed.access_token) {
        throw new Error(`Twitch token refresh failed: ${JSON.stringify(refreshed)}`);
    }

    await persistTokens(usesSharedProductionTokens(demo, runtime) ? false : demo, {
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token || refreshToken,
        expires_at: Date.now() + (refreshed.expires_in || 3600) * 1000
    });

    return refreshed.access_token;
}

async function sendTwitchChatMessage(message, { demo = false } = {}) {
    if (!(await isTwitchAnnounceConfigured({ demo }))) {
        return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const runtime = await resolveTwitchAnnounceRuntime(demo);
    const accessToken = await getValidChatAccessToken(demo);
    const trimmed = truncateChatMessage(message);

    const response = await fetch(TWITCH_CHAT_MESSAGES_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Client-Id': runtime.clientId,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            broadcaster_id: runtime.broadcasterId,
            sender_id: runtime.senderId,
            message: trimmed
        })
    });

    const payload = await response.json().catch(() => ({}));
    const row = Array.isArray(payload.data) ? payload.data[0] : null;

    if (!response.ok) {
        console.error('sendTwitchChatMessage failed:', response.status, JSON.stringify(payload));
        return { ok: false, skipped: false, reason: 'api_error', status: response.status, payload };
    }

    if (!row?.is_sent) {
        console.warn('sendTwitchChatMessage not sent:', JSON.stringify(row));
        return { ok: false, skipped: false, reason: row?.drop_reason?.code || 'not_sent', payload: row };
    }

    return { ok: true, messageId: row.message_id };
}

const DEDUPE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

async function sendTwitchOnce(dedupeKey, message, { demo = false } = {}) {
    const dedupePath = `meta/twitchNotifications/${dedupeKey}${demo ? '-demo' : ''}`;
    const ref = getDb().ref(dedupePath);
    const existing = await ref.once('value');

    if (existing.exists()) {
        const sentAt = existing.val()?.sentAt;
        if (sentAt && Date.now() - new Date(sentAt).getTime() < DEDUPE_TTL_MS) {
            return null;
        }
    }

    const result = await sendTwitchChatMessage(message, { demo });
    if (result?.ok) {
        await ref.set({
            sentAt: new Date().toISOString(),
            messageId: result.messageId || '',
            demo
        });
    }

    return result;
}

function appRoute(siteUrl, path) {
    const base = siteUrl.replace(/\/$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${base}${normalizedPath}`;
}

function tournamentLink(siteUrl, tournamentId) {
    return appRoute(siteUrl, `/tournaments/homm3/${tournamentId}`);
}

function matchCenterLink(siteUrl) {
    return appRoute(siteUrl, '/live');
}

function matchPairLink(siteUrl, tournamentId, stageIdx, pairIdx) {
    return appRoute(siteUrl, `/live/match/${tournamentId}/${stageIdx}/${pairIdx}`);
}

module.exports = {
    getTwitchAnnounceConfig,
    isTwitchAnnounceConfigured,
    shouldRouteTwitchAnnounceToDemo,
    sendTwitchChatMessage,
    sendTwitchOnce,
    tournamentLink,
    matchCenterLink,
    matchPairLink,
    truncateChatMessage,
    SETUP_PATH,
    DEMO_SETUP_PATH
};
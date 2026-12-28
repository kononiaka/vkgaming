const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { truncateChatMessage } = require('./twitchChatCore');

const TWITCH_CHAT_MESSAGES_URL = 'https://api.twitch.tv/helix/chat/messages';
const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const TOKEN_PATH = 'meta/twitchAnnounceTokens';
const SETUP_PATH = 'meta/twitchAnnounceSetup';

function getTwitchAnnounceConfig() {
    const twitch = functions.config().twitch || {};
    const telegramSite = functions.config().telegram || {};
    const siteUrl = String(
        twitch.announce_site_url || telegramSite.site_url || process.env.TWITCH_ANNOUNCE_SITE_URL || 'https://konoplay.com'
    )
        .trim()
        .replace(/\/$/, '');

    return {
        clientId: String(twitch.client_id || process.env.TWITCH_CLIENT_ID || '').trim(),
        clientSecret: String(twitch.client_secret || process.env.TWITCH_CLIENT_SECRET || '').trim(),
        broadcasterId: String(twitch.announce_broadcaster_id || process.env.TWITCH_ANNOUNCE_BROADCASTER_ID || '').trim(),
        senderId: String(
            twitch.announce_sender_id || twitch.announce_broadcaster_id || process.env.TWITCH_ANNOUNCE_SENDER_ID || ''
        ).trim(),
        configRefreshToken: String(twitch.announce_refresh_token || process.env.TWITCH_ANNOUNCE_REFRESH_TOKEN || '').trim(),
        enabled: twitch.announce_enabled !== 'false',
        siteUrl
    };
}

async function resolveTwitchAnnounceRuntime() {
    const cfg = getTwitchAnnounceConfig();
    const setupSnap = await getDb().ref(SETUP_PATH).once('value');
    const setup = setupSnap.val() || {};

    return {
        ...cfg,
        broadcasterId: cfg.broadcasterId || String(setup.broadcasterId || '').trim(),
        senderId: cfg.senderId || String(setup.senderId || setup.broadcasterId || '').trim(),
        configRefreshToken: cfg.configRefreshToken || String(setup.refreshToken || '').trim(),
        siteUrl: String(setup.siteUrl || cfg.siteUrl).replace(/\/$/, '')
    };
}

async function isTwitchAnnounceConfigured() {
    const runtime = await resolveTwitchAnnounceRuntime();
    return Boolean(
        runtime.enabled &&
            runtime.clientId &&
            runtime.clientSecret &&
            runtime.broadcasterId &&
            runtime.senderId &&
            runtime.configRefreshToken
    );
}

function getDb() {
    return admin.database();
}

async function loadRefreshToken() {
    const runtime = await resolveTwitchAnnounceRuntime();
    const snap = await getDb().ref(TOKEN_PATH).once('value');
    const stored = snap.val() || {};
    return stored.refresh_token || runtime.configRefreshToken || '';
}

async function persistTokens(payload) {
    if (!payload?.refresh_token) {
        return;
    }
    await getDb()
        .ref(TOKEN_PATH)
        .set({
            refresh_token: payload.refresh_token,
            access_token: payload.access_token || '',
            expires_at: payload.expires_at || 0,
            updatedAt: new Date().toISOString()
        });
}

async function getValidChatAccessToken() {
    const runtime = await resolveTwitchAnnounceRuntime();
    const refreshToken = await loadRefreshToken();
    if (!runtime.clientId || !runtime.clientSecret || !refreshToken) {
        throw new Error('Twitch chat announce is not configured (missing client or refresh token)');
    }

    const tokenSnap = await getDb().ref(TOKEN_PATH).once('value');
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

    await persistTokens({
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token || refreshToken,
        expires_at: Date.now() + (refreshed.expires_in || 3600) * 1000
    });

    return refreshed.access_token;
}

async function sendTwitchChatMessage(message) {
    if (!(await isTwitchAnnounceConfigured())) {
        return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const runtime = await resolveTwitchAnnounceRuntime();
    const accessToken = await getValidChatAccessToken();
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

async function sendTwitchOnce(dedupeKey, message) {
    const ref = getDb().ref(`meta/twitchNotifications/${dedupeKey}`);
    const existing = await ref.once('value');

    if (existing.exists()) {
        const sentAt = existing.val()?.sentAt;
        if (sentAt && Date.now() - new Date(sentAt).getTime() < DEDUPE_TTL_MS) {
            return null;
        }
    }

    const result = await sendTwitchChatMessage(message);
    if (result?.ok) {
        await ref.set({
            sentAt: new Date().toISOString(),
            messageId: result.messageId || ''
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
    sendTwitchChatMessage,
    sendTwitchOnce,
    tournamentLink,
    matchCenterLink,
    matchPairLink,
    truncateChatMessage
};
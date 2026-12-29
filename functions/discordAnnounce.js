const admin = require('firebase-admin');
const { getDiscordConfig, getTelegramConfigRaw, getTwitchConfig } = require('./runtimeConfig');
const { isDemoTournament } = require('./tournamentDemo');

const DEDUPE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_CONTENT_LENGTH = 2000;

function getDiscordAnnounceConfig() {
    const discord = getDiscordConfig();
    const telegramSite = getTelegramConfigRaw();
    const twitch = getTwitchConfig();
    const siteUrl = String(
        discord.announce_site_url || twitch.announce_site_url || telegramSite.site_url || 'https://konoplay.com'
    )
        .trim()
        .replace(/\/$/, '');

    return {
        webhookUrl: String(discord.announcements_webhook_url || discord.webhook_url || process.env.DISCORD_ANNOUNCEMENTS_WEBHOOK_URL || '').trim(),
        demoWebhookUrl: String(discord.demo_webhook_url || process.env.DISCORD_DEMO_WEBHOOK_URL || '').trim(),
        enabled: discord.announce_enabled !== 'false',
        siteUrl
    };
}

function shouldRouteDiscordAnnounceToDemo(routing = {}) {
    const discord = getDiscordConfig();
    if (discord.force_demo_webhook === 'true') {
        return true;
    }
    if (process.env.FUNCTIONS_EMULATOR === 'true') {
        return true;
    }
    const notifyEnvironment = String(getTelegramConfigRaw().notify_environment || 'production').toLowerCase();
    if (notifyEnvironment === 'development' || notifyEnvironment === 'staging') {
        return true;
    }
    const tournament = routing.tournament;
    if (tournament && isDemoTournament(tournament, routing.tournamentId)) {
        return true;
    }
    return false;
}

function isDiscordAnnounceConfigured({ demo = false } = {}) {
    const cfg = getDiscordAnnounceConfig();
    if (!cfg.enabled) {
        return false;
    }
    const url = demo ? cfg.demoWebhookUrl : cfg.webhookUrl;
    return Boolean(url);
}

function resolveWebhookUrl(demo = false) {
    const cfg = getDiscordAnnounceConfig();
    return demo ? cfg.demoWebhookUrl : cfg.webhookUrl;
}

function truncateDiscordContent(content) {
    const text = String(content || '').trim();
    if (text.length <= MAX_CONTENT_LENGTH) {
        return text;
    }
    return `${text.slice(0, MAX_CONTENT_LENGTH - 1)}…`;
}

async function sendDiscordWebhookMessage(content, { demo = false } = {}) {
    const webhookUrl = resolveWebhookUrl(demo);
    if (!webhookUrl) {
        return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: truncateDiscordContent(content) })
    });

    if (!response.ok) {
        const body = await response.text().catch(() => '');
        console.error('Discord webhook failed:', response.status, body.slice(0, 500));
        return { ok: false, skipped: false, reason: 'api_error', status: response.status };
    }

    return { ok: true };
}

function getDb() {
    return admin.database();
}

async function sendDiscordOnce(dedupeKey, content, { demo = false } = {}) {
    if (!isDiscordAnnounceConfigured({ demo })) {
        return { ok: false, skipped: true, reason: 'not_configured' };
    }

    const dedupePath = `meta/discordNotifications/${dedupeKey}${demo ? '-demo' : ''}`;
    const ref = getDb().ref(dedupePath);
    const existing = await ref.once('value');

    if (existing.exists()) {
        const sentAt = existing.val()?.sentAt;
        if (sentAt && Date.now() - new Date(sentAt).getTime() < DEDUPE_TTL_MS) {
            return null;
        }
    }

    const result = await sendDiscordWebhookMessage(content, { demo });
    if (result?.ok) {
        await ref.set({
            sentAt: new Date().toISOString(),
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
    getDiscordAnnounceConfig,
    shouldRouteDiscordAnnounceToDemo,
    isDiscordAnnounceConfigured,
    sendDiscordOnce,
    sendDiscordWebhookMessage,
    tournamentLink,
    matchCenterLink,
    matchPairLink
};
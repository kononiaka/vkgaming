const crypto = require('crypto');
const admin = require('firebase-admin');

function buildTwitchEventSubConfig(firebaseTwitch = {}) {
    const twitch = firebaseTwitch && typeof firebaseTwitch === 'object' ? firebaseTwitch : {};
    return {
        clientId: String(twitch.client_id || process.env.TWITCH_CLIENT_ID || '').trim(),
        clientSecret: String(twitch.client_secret || process.env.TWITCH_CLIENT_SECRET || '').trim(),
        webhookSecret: String(twitch.webhook_secret || process.env.TWITCH_WEBHOOK_SECRET || '').trim(),
        discordWebhookUrl: String(twitch.discord_webhook_url || process.env.DISCORD_WEBHOOK_URL || '').trim()
    };
}

function normalizeTwitchEventSubSignature(headerValue) {
    const raw = String(headerValue || '').trim();
    if (!raw) {
        return '';
    }
    return raw.replace(/^sha256=/i, '');
}

function verifyTwitchEventSubSignature(messageId, messageTimestamp, rawBody, signatureHeader, secret) {
    if (!secret || !messageId || !messageTimestamp || rawBody == null || !signatureHeader) {
        return false;
    }

    const bodyString = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
    const hmacMessage = `${messageId}${messageTimestamp}${bodyString}`;
    const expectedHex = crypto.createHmac('sha256', secret).update(hmacMessage).digest('hex');
    const receivedHex = normalizeTwitchEventSubSignature(signatureHeader);

    const expectedBuf = Buffer.from(expectedHex, 'utf8');
    const receivedBuf = Buffer.from(receivedHex, 'utf8');
    if (expectedBuf.length !== receivedBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function parseTwitchEventSubBody(rawBody) {
    const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
    if (!text.trim()) {
        return null;
    }
    try {
        return JSON.parse(text);
    } catch (_) {
        return null;
    }
}

async function postDiscordLiveAnnouncement(webhookUrl, login) {
    const trimmedUrl = String(webhookUrl || '').trim();
    const trimmedLogin = String(login || '').trim();
    if (!trimmedUrl || !trimmedLogin) {
        return;
    }

    const watchUrl = `https://www.twitch.tv/${trimmedLogin}`;
    try {
        const response = await fetch(trimmedUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                content: `**${trimmedLogin}** is live on Twitch: ${watchUrl}`
            })
        });
        if (!response.ok) {
            console.error('Discord live announcement failed:', response.status, await response.text().catch(() => ''));
        }
    } catch (error) {
        console.error('Discord live announcement error:', error.message);
    }
}

async function applyStreamEventSubNotification(db, payload, config) {
    const subscriptionType = String(payload?.subscription?.type || '').trim();
    const broadcasterId = String(payload?.event?.broadcaster_user_id || '').trim();
    const broadcasterLogin = String(payload?.event?.broadcaster_user_login || '')
        .trim()
        .toLowerCase();

    if (!broadcasterLogin) {
        throw new Error('Missing broadcaster_user_login');
    }

    if (subscriptionType !== 'stream.online' && subscriptionType !== 'stream.offline') {
        return { ignored: true, subscriptionType };
    }

    const isLive = subscriptionType === 'stream.online';

    await db.ref(`liveStreams/${broadcasterLogin}`).update({
        isLive,
        broadcasterId: broadcasterId || null,
        updatedAt: admin.database.ServerValue.TIMESTAMP
    });

    if (isLive && config.discordWebhookUrl) {
        await postDiscordLiveAnnouncement(config.discordWebhookUrl, broadcasterLogin);
    }

    return { subscriptionType, broadcasterLogin, isLive };
}

module.exports = {
    buildTwitchEventSubConfig,
    verifyTwitchEventSubSignature,
    parseTwitchEventSubBody,
    applyStreamEventSubNotification,
    postDiscordLiveAnnouncement
};
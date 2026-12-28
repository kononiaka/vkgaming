const functions = require('firebase-functions');

const { isDemoTournament } = require('./tournamentDemo');

const TELEGRAM_API = 'https://api.telegram.org';
const TELEGRAM_BOT_USERNAME = 'konoplay_bot';

function getTelegramConfig() {
    const cfg = functions.config().telegram || {};
    return {
        botToken: cfg.bot_token || '',
        channelId: cfg.channel_id || '',
        chatId: cfg.chat_id || '',
        testChatId: cfg.test_chat_id || '',
        notifyEnvironment: String(cfg.notify_environment || 'production').toLowerCase(),
        forceTestChat: cfg.force_test_chat === 'true',
        siteUrl: (cfg.site_url || 'https://kononiaka.github.io').replace(/\/$/, ''),
        botUsername: cfg.bot_username || TELEGRAM_BOT_USERNAME,
        announcementImageUrl: cfg.announcement_image_url || ''
    };
}

function shouldRouteToTestChat(routing = {}) {
    const { forceTestChat, notifyEnvironment } = getTelegramConfig();

    if (forceTestChat) {
        return true;
    }
    if (process.env.FUNCTIONS_EMULATOR === 'true') {
        return true;
    }
    if (notifyEnvironment === 'development' || notifyEnvironment === 'staging') {
        return true;
    }
    const tournament = routing.tournament;
    if (tournament && isDemoTournament(tournament, routing.tournamentId)) {
        return true;
    }
    return false;
}

function resolveTelegramChatId(routing = {}, explicitChatId = '') {
    if (explicitChatId) {
        return explicitChatId;
    }

    const { channelId, testChatId } = getTelegramConfig();
    if (shouldRouteToTestChat(routing)) {
        if (testChatId) {
            return testChatId;
        }
        console.warn('Telegram test_chat_id missing — skip (demo/staging would have posted to production)');
        return '';
    }
    return channelId;
}

function appendTelegramHashtags(text, tags = []) {
    const normalized = (Array.isArray(tags) ? tags : [])
        .map((tag) => String(tag || '').trim().replace(/^#/, ''))
        .filter(Boolean);
    if (!normalized.length) {
        return text;
    }
    return `${text}\n\n${normalized.map((tag) => `#${tag}`).join(' ')}`;
}

function inlineUrlKeyboard(buttons = []) {
    const row = buttons
        .filter((button) => button?.text && button?.url)
        .map((button) => ({ text: button.text, url: button.url }));
    if (!row.length) {
        return null;
    }
    return { inline_keyboard: [row] };
}

function getTelegramBotUsername() {
    return getTelegramConfig().botUsername || TELEGRAM_BOT_USERNAME;
}

function isTelegramConfigured() {
    const { botToken, channelId, testChatId } = getTelegramConfig();
    return Boolean(botToken && (channelId || testChatId));
}

function isBotConfigured() {
    const { botToken } = getTelegramConfig();
    return Boolean(botToken);
}

async function postTelegramMessage(body) {
    const { botToken } = getTelegramConfig();

    if (!botToken) {
        console.warn('Telegram bot token missing — skip notification');
        return { ok: false, skipped: true };
    }

    const response = await fetch(`${TELEGRAM_API}/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
        console.error('Telegram sendMessage failed:', JSON.stringify(data));
        return { ok: false, error: data };
    }

    return { ok: true, messageId: data.result?.message_id };
}

async function postTelegramPhoto(body) {
    const { botToken } = getTelegramConfig();

    if (!botToken) {
        console.warn('Telegram bot token missing — skip photo notification');
        return { ok: false, skipped: true };
    }

    const response = await fetch(`${TELEGRAM_API}/bot${botToken}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
        console.error('Telegram sendPhoto failed:', JSON.stringify(data));
        return { ok: false, error: data };
    }

    return { ok: true, messageId: data.result?.message_id, usedPhoto: true };
}

async function postTelegramApi(method, body) {
    const { botToken } = getTelegramConfig();

    if (!botToken) {
        console.warn('Telegram bot token missing — skip notification');
        return { ok: false, skipped: true };
    }

    const response = await fetch(`${TELEGRAM_API}/bot${botToken}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
        console.error(`Telegram ${method} failed:`, JSON.stringify(data));
        return { ok: false, error: data };
    }

    return { ok: true, messageId: data.result?.message_id };
}

async function sendTelegramMessage(text, options = {}) {
    const chatId = resolveTelegramChatId(options.routing || {}, options.chatId);

    if (!chatId) {
        console.warn('Telegram chat not configured — skip notification');
        return { ok: false, skipped: true };
    }

    const photoUrl = options.photoUrl || '';
    const replyMarkup = options.replyMarkup || null;

    if (photoUrl && String(text || '').length <= 1024) {
        const photoBody = {
            chat_id: chatId,
            photo: photoUrl,
            caption: text
        };

        if (options.parseMode) {
            photoBody.parse_mode = options.parseMode;
        }
        if (replyMarkup) {
            photoBody.reply_markup = replyMarkup;
        }

        const photoResult = await postTelegramPhoto(photoBody);
        if (photoResult.ok || photoResult.skipped) {
            return { ...photoResult, usedPhoto: true, chatId };
        }

        console.warn('Telegram sendPhoto failed — falling back to sendMessage');
    }

    const body = {
        chat_id: chatId,
        text,
        disable_web_page_preview: options.disablePreview !== false
    };

    if (options.parseMode) {
        body.parse_mode = options.parseMode;
    }
    if (replyMarkup) {
        body.reply_markup = replyMarkup;
    }

    const result = await postTelegramMessage(body);
    return { ...result, usedPhoto: false, chatId };
}

async function editTelegramChannelMessage(chatId, messageId, text, options = {}) {
    if (!chatId || messageId == null) {
        return { ok: false, skipped: true };
    }

    const replyMarkup = options.replyMarkup || null;
    const method = options.usedPhoto ? 'editMessageCaption' : 'editMessageText';
    const body = {
        chat_id: chatId,
        message_id: messageId
    };

    if (options.usedPhoto) {
        body.caption = text;
    } else {
        body.text = text;
        body.disable_web_page_preview = options.disablePreview !== false;
    }

    if (options.parseMode) {
        body.parse_mode = options.parseMode;
    }
    if (replyMarkup) {
        body.reply_markup = replyMarkup;
    }

    return postTelegramApi(method, body);
}

/** Bug reports & pilot alerts → private VKGaming (`telegram.test_chat_id`), not public community chat. */
async function sendTelegramStaffMessage(text, options = {}) {
    const { testChatId } = getTelegramConfig();
    if (!testChatId) {
        console.warn('Telegram test_chat_id missing — skip bug-report notification');
        return { ok: false, skipped: true };
    }
    return sendTelegramMessage(text, { ...options, chatId: testChatId });
}

async function sendTelegramDirectMessage(chatId, text, options = {}) {
    if (!chatId) {
        return { ok: false, skipped: true };
    }

    const photoUrl = options.photoUrl || '';
    if (photoUrl && String(text || '').length <= 1024) {
        const photoBody = {
            chat_id: chatId,
            photo: photoUrl,
            caption: text
        };

        if (options.parseMode) {
            photoBody.parse_mode = options.parseMode;
        }

        const photoResult = await postTelegramPhoto(photoBody);
        if (photoResult.ok || photoResult.skipped) {
            return photoResult;
        }

        console.warn('Telegram DM sendPhoto failed — falling back to sendMessage');
    }

    const body = {
        chat_id: chatId,
        text,
        disable_web_page_preview: options.disablePreview !== false
    };

    if (options.parseMode) {
        body.parse_mode = options.parseMode;
    }

    return postTelegramMessage(body);
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function formatSchedule(iso) {
    if (!iso) {
        return 'TBD';
    }

    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return 'TBD';
    }

    return date.toLocaleString('en-GB', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Europe/Kyiv',
        timeZoneName: 'short'
    });
}

/** Human-readable cup start for Russian Telegram copy (Europe/Kyiv). */
function formatTournamentDateRu(iso) {
    if (!iso) {
        return 'TBD';
    }

    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return 'TBD';
    }

    return date.toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Europe/Kyiv'
    });
}

function appRoute(siteUrl, path) {
    const base = siteUrl.replace(/\/$/, '');
    const normalized = path.startsWith('/') ? path : `/${path}`;
    return `${base}/#${normalized}`;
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

function useDigestOnlyMode() {
    const cfg = functions.config().telegram || {};
    return cfg.instant_notifications !== 'true';
}

module.exports = {
    getTelegramConfig,
    getTelegramBotUsername,
    isTelegramConfigured,
    isBotConfigured,
    shouldRouteToTestChat,
    resolveTelegramChatId,
    appendTelegramHashtags,
    inlineUrlKeyboard,
    sendTelegramMessage,
    sendTelegramStaffMessage,
    editTelegramChannelMessage,
    sendTelegramDirectMessage,
    escapeHtml,
    formatSchedule,
    formatTournamentDateRu,
    tournamentLink,
    matchCenterLink,
    matchPairLink,
    appRoute,
    useDigestOnlyMode
};

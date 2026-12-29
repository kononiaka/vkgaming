require('./loadEnv');

/**
 * Server config from process.env (functions/.env in deploy).
 * Replaces deprecated functions.config() / Runtime Config (shuts down March 2027).
 *
 * Legacy values: firebase functions:config:get → copy into functions/.env (never commit secrets).
 * Optional Secret Manager backup: firebase functions:config:export --force
 */

const env = (key, fallback = '') => {
    const value = process.env[key];
    if (value === undefined || value === null || String(value).trim() === '') {
        return fallback;
    }
    return String(value);
};

function getDonationAlertsConfig() {
    return {
        client_secret: env('DONATIONALERTS_CLIENT_SECRET')
    };
}

function getBmcConfig() {
    return {
        webhook_secret: env('BMC_WEBHOOK_SECRET')
    };
}

function getOpenaiConfig() {
    return {
        api_key: env('OPENAI_API_KEY')
    };
}

function getYoutubeConfig() {
    return {
        client_id: env('YOUTUBE_CLIENT_ID'),
        client_secret: env('YOUTUBE_CLIENT_SECRET')
    };
}

function getTwitchConfig() {
    return {
        client_id: env('TWITCH_CLIENT_ID'),
        client_secret: env('TWITCH_CLIENT_SECRET'),
        webhook_secret: env('TWITCH_WEBHOOK_SECRET'),
        discord_webhook_url: env('DISCORD_WEBHOOK_URL'),
        announce_broadcaster_id: env('TWITCH_ANNOUNCE_BROADCASTER_ID'),
        announce_sender_id: env('TWITCH_ANNOUNCE_SENDER_ID'),
        announce_refresh_token: env('TWITCH_ANNOUNCE_REFRESH_TOKEN'),
        announce_demo_broadcaster_id: env('TWITCH_ANNOUNCE_DEMO_BROADCASTER_ID'),
        announce_demo_sender_id: env('TWITCH_ANNOUNCE_DEMO_SENDER_ID'),
        announce_demo_refresh_token: env('TWITCH_ANNOUNCE_DEMO_REFRESH_TOKEN'),
        announce_site_url: env('TWITCH_ANNOUNCE_SITE_URL'),
        announce_oauth_redirect_uri: env('TWITCH_ANNOUNCE_OAUTH_REDIRECT_URI'),
        announce_enabled: env('TWITCH_ANNOUNCE_ENABLED', 'true'),
        force_demo_channel: env('TWITCH_FORCE_DEMO_CHANNEL')
    };
}

function getTelegramConfigRaw() {
    return {
        bot_token: env('TELEGRAM_BOT_TOKEN'),
        channel_id: env('TELEGRAM_CHANNEL_ID'),
        chat_id: env('TELEGRAM_CHAT_ID'),
        test_chat_id: env('TELEGRAM_TEST_CHAT_ID'),
        notify_environment: env('TELEGRAM_NOTIFY_ENVIRONMENT', 'production'),
        force_test_chat: env('TELEGRAM_FORCE_TEST_CHAT'),
        site_url: env('TELEGRAM_SITE_URL'),
        bot_username: env('TELEGRAM_BOT_USERNAME'),
        announcement_image_url: env('TELEGRAM_ANNOUNCEMENT_IMAGE_URL'),
        test_secret: env('TELEGRAM_TEST_SECRET'),
        instant_notifications: env('TELEGRAM_INSTANT_NOTIFICATIONS'),
        functions_base_url: env('TELEGRAM_FUNCTIONS_BASE_URL')
    };
}

function getDiscordConfig() {
    return {
        announcements_webhook_url: env('DISCORD_ANNOUNCEMENTS_WEBHOOK_URL'),
        webhook_url: env('DISCORD_WEBHOOK_URL'),
        demo_webhook_url: env('DISCORD_DEMO_WEBHOOK_URL'),
        announce_site_url: env('DISCORD_ANNOUNCE_SITE_URL'),
        announce_enabled: env('DISCORD_ANNOUNCE_ENABLED', 'true'),
        force_demo_webhook: env('DISCORD_FORCE_DEMO_WEBHOOK')
    };
}

function getPolarConfigRaw() {
    return {
        webhook_secret: env('POLAR_WEBHOOK_SECRET'),
        product_standard_10: env('POLAR_PRODUCT_STANDARD_10'),
        product_all_access_20: env('POLAR_PRODUCT_ALL_ACCESS_20'),
        product_pro_49: env('POLAR_PRODUCT_PRO_49'),
        customer_portal_url: env('POLAR_CUSTOMER_PORTAL_URL')
    };
}

module.exports = {
    getDonationAlertsConfig,
    getBmcConfig,
    getOpenaiConfig,
    getYoutubeConfig,
    getTwitchConfig,
    getTelegramConfigRaw,
    getDiscordConfig,
    getPolarConfigRaw
};

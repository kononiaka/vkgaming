const functions = require('firebase-functions');
const core = require('./twitchEventSubCore');

function getTwitchEventSubConfig() {
    const twitch = functions.config().twitch || {};
    return core.buildTwitchEventSubConfig(twitch);
}

function createTwitchEventSubHandler(db) {
    return async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).send('Method Not Allowed');
        }

        const config = getTwitchEventSubConfig();
        if (!config.webhookSecret) {
            console.error('Twitch EventSub webhook secret is not configured');
            return res.status(500).send('Webhook not configured');
        }

        const messageId = req.headers['twitch-eventsub-message-id'];
        const messageTimestamp = req.headers['twitch-eventsub-message-timestamp'];
        const messageType = req.headers['twitch-eventsub-message-type'];
        const messageSignature = req.headers['twitch-eventsub-message-signature'];
        const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));

        if (
            !core.verifyTwitchEventSubSignature(
                messageId,
                messageTimestamp,
                rawBody,
                messageSignature,
                config.webhookSecret
            )
        ) {
            console.error('Twitch EventSub signature verification failed');
            return res.status(403).send('Invalid signature');
        }

        const body = core.parseTwitchEventSubBody(rawBody);
        if (!body) {
            return res.status(400).send('Invalid JSON');
        }

        if (messageType === 'webhook_callback_verification') {
            const challenge = body?.challenge;
            if (!challenge) {
                return res.status(400).send('Missing challenge');
            }
            res.set('Content-Type', 'text/plain; charset=utf-8');
            return res.status(200).send(String(challenge));
        }

        if (messageType === 'revocation') {
            console.warn('Twitch EventSub subscription revoked:', JSON.stringify(body?.subscription || {}));
            return res.status(204).send();
        }

        if (messageType !== 'notification') {
            return res.status(204).send();
        }

        try {
            const result = await core.applyStreamEventSubNotification(db, body, config);
            console.log('twitchEventSub notification ->', result);
            return res.status(204).send();
        } catch (error) {
            console.error('Twitch EventSub notification failed:', error.message);
            return res.status(500).send('processing failed');
        }
    };
}

module.exports = {
    createTwitchEventSubHandler,
    getTwitchEventSubConfig,
    ...core
};
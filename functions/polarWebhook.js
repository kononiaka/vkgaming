const functions = require('firebase-functions');
const core = require('./polarWebhookCore');

function getPolarConfig() {
    const polar = functions.config().polar || {};
    return core.buildPolarConfig(polar);
}

function createPolarWebhookHandler(db) {
    return async (req, res) => {
        if (req.method !== 'POST') {
            return res.status(405).send('Method Not Allowed');
        }

        const config = getPolarConfig();
        if (!config.webhookSecret) {
            console.error('Polar webhook secret is not configured');
            return res.status(500).send('Webhook not configured');
        }

        const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
        const headers = {
            'webhook-id': req.headers['webhook-id'],
            'webhook-timestamp': req.headers['webhook-timestamp'],
            'webhook-signature': req.headers['webhook-signature']
        };

        if (!core.verifyPolarWebhookSignature(rawBody, headers, config.webhookSecret)) {
            console.error('Polar webhook signature verification failed');
            return res.status(403).send('Invalid signature');
        }

        let payload;
        try {
            payload = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));
        } catch (_) {
            return res.status(400).send('Invalid JSON');
        }

        const eventType = String(payload?.type || '').trim();
        const webhookId = String(headers['webhook-id'] || '').trim();

        if (!eventType) {
            return res.status(400).send('Missing event type');
        }

        try {
            const result = await core.processPolarWebhookEvent(db, payload, eventType, webhookId, config);
            console.log(`polarWebhook ${eventType} ->`, result);
            return res.status(202).send('ok');
        } catch (error) {
            console.error(`Polar webhook ${eventType} failed:`, error.message);
            return res.status(500).send('processing failed');
        }
    };
}

module.exports = {
    createPolarWebhookHandler,
    getPolarConfig,
    ...core
};

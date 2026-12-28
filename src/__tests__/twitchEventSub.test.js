const crypto = require('crypto');

const {
    verifyTwitchEventSubSignature,
    buildTwitchEventSubConfig,
    applyStreamEventSubNotification
} = require('../../functions/twitchEventSubCore');

function signTwitchEventSub({ messageId, timestamp, body, secret }) {
    const rawBody = typeof body === 'string' ? body : JSON.stringify(body);
    const hmacMessage = `${messageId}${timestamp}${rawBody}`;
    const hex = crypto.createHmac('sha256', secret).update(hmacMessage).digest('hex');
    return { rawBody, signature: `sha256=${hex}` };
}

function createMemoryDb() {
    const nodes = {};
    return {
        nodes,
        ref(path) {
            return {
                update(patch) {
                    nodes[path] = { ...(nodes[path] || {}), ...patch };
                    return Promise.resolve();
                }
            };
        }
    };
}

describe('Twitch EventSub core', () => {
    test('buildTwitchEventSubConfig reads firebase config and env', () => {
        const config = buildTwitchEventSubConfig({
            client_id: 'cid',
            webhook_secret: 'whsec',
            discord_webhook_url: 'https://discord.example/hook'
        });
        expect(config.clientId).toBe('cid');
        expect(config.webhookSecret).toBe('whsec');
        expect(config.discordWebhookUrl).toBe('https://discord.example/hook');
    });

    test('verifyTwitchEventSubSignature accepts valid sha256 header', () => {
        const secret = 'my-eventsub-secret';
        const messageId = 'evt-1';
        const timestamp = '1700000000';
        const body = JSON.stringify({ subscription: { type: 'stream.online' } });
        const { rawBody, signature } = signTwitchEventSub({ messageId, timestamp, body, secret });

        expect(
            verifyTwitchEventSubSignature(messageId, timestamp, rawBody, signature, secret)
        ).toBe(true);
        expect(
            verifyTwitchEventSubSignature(messageId, timestamp, rawBody, 'sha256=deadbeef', secret)
        ).toBe(false);
    });

    test('applyStreamEventSubNotification updates liveStreams', async () => {
        const db = createMemoryDb();
        const config = { discordWebhookUrl: '' };

        await applyStreamEventSubNotification(
            db,
            {
                subscription: { type: 'stream.online' },
                event: { broadcaster_user_id: '99', broadcaster_user_login: 'CasterName' }
            },
            config
        );

        expect(db.nodes['liveStreams/castername']).toMatchObject({
            isLive: true,
            broadcasterId: '99'
        });

        await applyStreamEventSubNotification(
            db,
            {
                subscription: { type: 'stream.offline' },
                event: { broadcaster_user_id: '99', broadcaster_user_login: 'castername' }
            },
            config
        );

        expect(db.nodes['liveStreams/castername'].isLive).toBe(false);
    });
});
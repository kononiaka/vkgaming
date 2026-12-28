/**
 * Manage Twitch EventSub stream.online / stream.offline webhook subscriptions.
 *
 * Usage:
 *   node scripts/twitch-subscribe.js --callback https://us-central1-<PROJECT>.cloudfunctions.net/twitchEventSub --login somebroadcaster
 *   node scripts/twitch-subscribe.js --callback <URL> --login a --login b
 *   node scripts/twitch-subscribe.js --list
 *
 * Env (or functions config mirrored in functions/.env for local runs):
 *   TWITCH_CLIENT_ID
 *   TWITCH_CLIENT_SECRET
 *   TWITCH_WEBHOOK_SECRET  (must match twitch.webhook_secret on the deployed function)
 */

const DEFAULT_CALLBACK =
    'https://us-central1-test-prod-app-81915.cloudfunctions.net/twitchEventSub';

const parseArgs = () => {
    const args = process.argv.slice(2);
    const result = {
        listOnly: false,
        callback: process.env.TWITCH_EVENTSUB_CALLBACK_URL || DEFAULT_CALLBACK,
        logins: []
    };

    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === '--list') {
            result.listOnly = true;
        } else if (arg === '--callback' && args[i + 1]) {
            result.callback = args[i + 1];
            i += 1;
        } else if ((arg === '--login' || arg === '-l') && args[i + 1]) {
            result.logins.push(args[i + 1].trim().toLowerCase());
            i += 1;
        } else if (arg === '--help' || arg === '-h') {
            console.log(`Usage:
  node scripts/twitch-subscribe.js --callback <URL> --login <twitch_login> [--login ...]
  node scripts/twitch-subscribe.js --list

Set TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET, TWITCH_WEBHOOK_SECRET in the environment.`);
            process.exit(0);
        }
    }

    result.logins = [...new Set(result.logins.filter(Boolean))];
    return result;
};

async function getAppAccessToken(clientId, clientSecret) {
    const tokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'client_credentials'
        }).toString()
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(`App access token failed: ${JSON.stringify(tokenData)}`);
    }
    return tokenData.access_token;
}

async function helix(clientId, accessToken, path, options = {}) {
    const response = await fetch(`https://api.twitch.tv/helix${path}`, {
        ...options,
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Client-Id': clientId,
            'Content-Type': 'application/json',
            ...(options.headers || {})
        }
    });
    const text = await response.text();
    let data;
    try {
        data = text ? JSON.parse(text) : {};
    } catch (_) {
        data = { raw: text };
    }
    if (!response.ok) {
        throw new Error(`Helix ${options.method || 'GET'} ${path} -> ${response.status}: ${text}`);
    }
    return data;
}

async function resolveBroadcasterIds(clientId, accessToken, logins) {
    const params = new URLSearchParams();
    logins.forEach((login) => params.append('login', login));
    const data = await helix(clientId, accessToken, `/users?${params.toString()}`);
    const byLogin = {};
    (data.data || []).forEach((user) => {
        byLogin[String(user.login).toLowerCase()] = user.id;
    });
    return byLogin;
}

async function createSubscription(clientId, accessToken, { type, broadcasterUserId, callback, secret }) {
    return helix(clientId, accessToken, '/eventsub/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
            type,
            version: '1',
            condition: { broadcaster_user_id: broadcasterUserId },
            transport: {
                method: 'webhook',
                callback,
                secret
            }
        })
    });
}

async function listSubscriptions(clientId, accessToken) {
    const data = await helix(clientId, accessToken, '/eventsub/subscriptions');
    return data.data || [];
}

async function main() {
    const { listOnly, callback, logins } = parseArgs();

    const clientId = process.env.TWITCH_CLIENT_ID || '';
    const clientSecret = process.env.TWITCH_CLIENT_SECRET || '';
    const webhookSecret = process.env.TWITCH_WEBHOOK_SECRET || '';

    if (!clientId || !clientSecret) {
        console.error('Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET.');
        process.exit(1);
    }

    const accessToken = await getAppAccessToken(clientId, clientSecret);

    if (listOnly) {
        const subs = await listSubscriptions(clientId, accessToken);
        console.log(JSON.stringify(subs, null, 2));
        return;
    }

    if (logins.length === 0) {
        console.error('Provide at least one --login or use --list.');
        process.exit(1);
    }

    if (!webhookSecret || webhookSecret.length < 10) {
        console.error('Set TWITCH_WEBHOOK_SECRET (10–100 chars, same value as on the Cloud Function).');
        process.exit(1);
    }

    const idsByLogin = await resolveBroadcasterIds(clientId, accessToken, logins);
    for (const login of logins) {
        const broadcasterUserId = idsByLogin[login];
        if (!broadcasterUserId) {
            console.error(`Unknown Twitch login: ${login}`);
            continue;
        }

        for (const type of ['stream.online', 'stream.offline']) {
            try {
                const created = await createSubscription(clientId, accessToken, {
                    type,
                    broadcasterUserId,
                    callback,
                    secret: webhookSecret
                });
                const sub = created.data?.[0];
                console.log(
                    `Created ${type} for ${login} (${broadcasterUserId}) -> status=${sub?.status || 'unknown'} id=${sub?.id || '?'}`
                );
            } catch (error) {
                console.error(`Failed ${type} for ${login}:`, error.message);
            }
        }
    }

    const subs = await listSubscriptions(clientId, accessToken);
    const enabled = subs.filter((s) => s.status === 'enabled');
    console.log(`Active subscriptions: ${enabled.length} enabled / ${subs.length} total`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
/**
 * Point demo cup Twitch chat posts at another channel (production bot token stays the same).
 *
 * The production connected account (e.g. @condorawful) must be a moderator on the target channel,
 * unless you use a separate demo OAuth (?mode=demo) for that channel instead.
 *
 * Usage:
 *   TWITCH_CLIENT_ID=... TWITCH_CLIENT_SECRET=... node scripts/twitch-set-demo-channel.js --login other_channel
 */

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

async function resolveLogin(clientId, accessToken, login) {
    const params = new URLSearchParams({ login: login.trim().toLowerCase() });
    const res = await fetch(`https://api.twitch.tv/helix/users?${params.toString()}`, {
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Client-Id': clientId
        }
    });
    const data = await res.json();
    const user = data.data?.[0];
    if (!user?.id) {
        throw new Error(`Unknown Twitch login: ${login}`);
    }
    return user;
}

function parseArgs() {
    const args = process.argv.slice(2);
    let login = '';
    for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '--login' && args[i + 1]) {
            login = args[i + 1];
            i += 1;
        }
    }
    return { login };
}

async function main() {
    const clientId = process.env.TWITCH_CLIENT_ID || '';
    const clientSecret = process.env.TWITCH_CLIENT_SECRET || '';
    const databaseUrl = (process.env.FIREBASE_DATABASE_URL || 'https://test-prod-app-81915-default-rtdb.firebaseio.com')
        .replace(/\/$/, '');
    const { login } = parseArgs();

    if (!clientId || !clientSecret) {
        console.error('Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET.');
        process.exit(1);
    }
    if (!login) {
        console.error('Usage: node scripts/twitch-set-demo-channel.js --login <twitch_login>');
        process.exit(1);
    }

    const accessToken = await getAppAccessToken(clientId, clientSecret);
    const user = await resolveLogin(clientId, accessToken, login);

    const patch = {
        broadcasterId: user.id,
        login: user.login,
        displayName: user.display_name,
        demoTargetOnly: true,
        updatedAt: new Date().toISOString()
    };

    const response = await fetch(`${databaseUrl}/meta/twitchAnnounceDemoSetup.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
    });

    if (!response.ok) {
        const text = await response.text();
        console.error('RTDB PATCH failed (use Firebase console if rules block):', response.status, text);
        console.log('\nSet Firebase config instead:\n');
        console.log(`firebase functions:config:set twitch.announce_demo_broadcaster_id="${user.id}"`);
        process.exit(1);
    }

    console.log(`Demo cup chat will target @${user.login} (broadcaster_id=${user.id}).`);
    console.log('Production bot token is reused; that account must be mod on the demo channel.');
    console.log(`Or authorize on that channel: .../twitchAnnounceOAuth?mode=demo`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
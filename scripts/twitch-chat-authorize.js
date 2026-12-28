/**
 * One-time OAuth helper: obtain a refresh token for Twitch chat announcements.
 *
 * 1. Run: node scripts/twitch-chat-authorize.js
 * 2. Open the printed URL while logged in as the Konoplay channel (or mod bot).
 * 3. After redirect, paste the ?code=... value:
 *    node scripts/twitch-chat-authorize.js --code <authorization_code>
 *
 * Required scopes: user:write:chat
 * If the sender is a separate bot account, also authorize user:bot and have the
 * broadcaster grant channel:bot (or make the bot a moderator).
 *
 * Env: TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET
 * Optional: TWITCH_OAUTH_REDIRECT_URI (default http://localhost:3000/auth/twitch/callback)
 */

const DEFAULT_REDIRECT = 'http://localhost:3000/auth/twitch/callback';
const SCOPES = ['user:write:chat'];

function parseArgs() {
    const args = process.argv.slice(2);
    let code = '';
    let redirectUri = process.env.TWITCH_OAUTH_REDIRECT_URI || DEFAULT_REDIRECT;
    for (let i = 0; i < args.length; i += 1) {
        if (args[i] === '--code' && args[i + 1]) {
            code = args[i + 1];
            i += 1;
        } else if (args[i] === '--redirect' && args[i + 1]) {
            redirectUri = args[i + 1];
            i += 1;
        }
    }
    return { code, redirectUri };
}

async function main() {
    const clientId = process.env.TWITCH_CLIENT_ID || '';
    const clientSecret = process.env.TWITCH_CLIENT_SECRET || '';
    const { code, redirectUri } = parseArgs();

    if (!clientId || !clientSecret) {
        console.error('Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET.');
        process.exit(1);
    }

    if (!code) {
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: SCOPES.join(' ')
        });
        console.log('Open this URL in a browser (log in as the account that will post in chat):\n');
        console.log(`https://id.twitch.tv/oauth2/authorize?${params.toString()}\n`);
        console.log('Then run: node scripts/twitch-chat-authorize.js --code <code_from_redirect>');
        return;
    }

    const tokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            code,
            grant_type: 'authorization_code',
            redirect_uri: redirectUri
        }).toString()
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.access_token) {
        console.error('Token exchange failed:', JSON.stringify(tokenData));
        process.exit(1);
    }

    const userRes = await fetch('https://api.twitch.tv/helix/users', {
        headers: {
            Authorization: `Bearer ${tokenData.access_token}`,
            'Client-Id': clientId
        }
    });
    const userData = await userRes.json();
    const user = userData.data?.[0];

    console.log('\nAdd to Firebase Functions config (do not commit secrets):\n');
    console.log(`firebase functions:config:set twitch.announce_broadcaster_id="${user?.id || 'BROADCASTER_USER_ID'}"`);
    console.log(`firebase functions:config:set twitch.announce_sender_id="${user?.id || 'SENDER_USER_ID'}"`);
    console.log('firebase functions:config:set twitch.announce_refresh_token="PASTE_REFRESH_TOKEN_BELOW"');
    console.log(`\nRefresh token:\n${tokenData.refresh_token}\n`);
    if (user?.login) {
        console.log(`Account: ${user.display_name} (@${user.login}) id=${user.id}`);
    }
    console.log('\nThen: firebase deploy --only functions:notifyTwitchTournamentStatus,functions:notifyTwitchMatchLive,functions:notifyTwitchMatchResult,functions:notifyTwitchMatchSchedule');
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
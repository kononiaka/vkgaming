const functions = require('firebase-functions');
const admin = require('firebase-admin');

const SETUP_PATH = 'meta/twitchAnnounceSetup';

function getOAuthRedirectUri(req) {
    const configured = String(functions.config().twitch?.announce_oauth_redirect_uri || '').trim();
    if (configured) {
        return configured.replace(/\/$/, '');
    }
    const host = req.get('host') || 'us-central1-test-prod-app-81915.cloudfunctions.net';
    return `https://${host}/twitchAnnounceOAuth`;
}

function getTwitchClientCredentials() {
    const twitch = functions.config().twitch || {};
    return {
        clientId: String(twitch.client_id || process.env.TWITCH_CLIENT_ID || '').trim(),
        clientSecret: String(twitch.client_secret || process.env.TWITCH_CLIENT_SECRET || '').trim()
    };
}

function createTwitchAnnounceOAuthHandler() {
    return async (req, res) => {
        const { clientId, clientSecret } = getTwitchClientCredentials();
        if (!clientId || !clientSecret) {
            return res.status(500).send('Twitch client_id / client_secret not configured.');
        }

        const redirectUri = getOAuthRedirectUri(req);
        const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';

        if (!code) {
            const params = new URLSearchParams({
                client_id: clientId,
                redirect_uri: redirectUri,
                response_type: 'code',
                scope: 'user:write:chat'
            });
            return res.redirect(`https://id.twitch.tv/oauth2/authorize?${params.toString()}`);
        }

        try {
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
            if (!tokenRes.ok || !tokenData.refresh_token) {
                console.error('twitchAnnounceOAuth token error:', tokenData);
                return res.status(400).send(`Token exchange failed: ${JSON.stringify(tokenData)}`);
            }

            const userRes = await fetch('https://api.twitch.tv/helix/users', {
                headers: {
                    Authorization: `Bearer ${tokenData.access_token}`,
                    'Client-Id': clientId
                }
            });
            const userData = await userRes.json();
            const user = userData.data?.[0];
            if (!user?.id) {
                return res.status(400).send('Could not load Twitch user profile.');
            }

            const expiresAt = Date.now() + (tokenData.expires_in || 3600) * 1000;
            await admin.database().ref(SETUP_PATH).set({
                broadcasterId: user.id,
                senderId: user.id,
                refreshToken: tokenData.refresh_token,
                accessToken: tokenData.access_token,
                expiresAt,
                login: user.login || '',
                displayName: user.display_name || '',
                updatedAt: new Date().toISOString()
            });

            await admin.database().ref('meta/twitchAnnounceTokens').set({
                refresh_token: tokenData.refresh_token,
                access_token: tokenData.access_token,
                expires_at: expiresAt,
                updatedAt: new Date().toISOString()
            });

            const siteUrl = String(functions.config().twitch?.announce_site_url || 'https://konoplay.com').trim();
            await admin.database().ref(SETUP_PATH).update({ siteUrl });

            res.set('Content-Type', 'text/html; charset=utf-8');
            return res.status(200).send(
                `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:2rem">` +
                    `<h1>Twitch chat announcements connected</h1>` +
                    `<p>Posting as <strong>${user.display_name}</strong> (@${user.login}) in that channel's chat.</p>` +
                    `<p>You can close this tab. Cup/game hooks will post when tournaments update.</p>` +
                    `<p><small>Redirect URI used: ${redirectUri}</small></p>` +
                    `</body></html>`
            );
        } catch (error) {
            console.error('twitchAnnounceOAuth failed:', error);
            return res.status(500).send(error.message || 'OAuth failed');
        }
    };
}

module.exports = {
    createTwitchAnnounceOAuthHandler,
    SETUP_PATH
};
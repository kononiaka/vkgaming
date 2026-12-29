require('./loadEnv');
const functions = require('firebase-functions');
const admin = require('firebase-admin');
const crypto = require('crypto');

admin.initializeApp({
    databaseURL: 'https://test-prod-app-81915-default-rtdb.firebaseio.com'
});
const db = admin.database();
const DA_CLIENT_ID = '17904';
const OAUTH_CALLBACK_URL = 'https://us-central1-test-prod-app-81915.cloudfunctions.net/oauthCallback';
const UAH_TO_USD = 1 / 41;
const PUBLIC_DONATION_POOL_SHARE = 0.9;

function normalizeDonationToUsd(amount, currency = 'USD') {
    const value = parseFloat(amount || 0);
    if (value <= 0) {
        return 0;
    }

    const code = String(currency || 'USD').toUpperCase();
    if (code === 'UAH') {
        return value * UAH_TO_USD;
    }
    if (code === 'RUB') {
        return value / 90;
    }
    return value;
}

const FUNDABLE_TOURNAMENT_STATUSES = new Set(['Registration', 'Registration Started', 'Started!']);

function hasSecuredPoolFunding(tournament) {
    if (tournament?.poolFunded === true) {
        return true;
    }
    const collected = Number(tournament?.communityFundingUsd) || 0;
    return collected > 0;
}

function isFundableTournament(tournament) {
    return (
        tournament?.isPublic !== false &&
        FUNDABLE_TOURNAMENT_STATUSES.has(tournament?.status) &&
        hasSecuredPoolFunding(tournament)
    );
}

async function recordPlatformShare(amountUsd) {
    const share = Number(amountUsd) || 0;
    if (share <= 0) {
        return;
    }
    await db.ref('prizePoolFunding/platform').transaction((current) => (current || 0) + share);
}

async function appendPrizePoolHistory(tournamentId, entry) {
    if (!tournamentId || !entry) {
        return;
    }
    const amountUsd = Number(entry.amountUsd) || 0;
    if (amountUsd <= 0 && entry.type !== 'note') {
        return;
    }
    await db.ref(`tournaments/heroes3/${tournamentId}/prizePoolHistory`).push({
        ...entry,
        amountUsd,
        at: entry.at || new Date().toISOString()
    });
}

function parseTargetTournamentIds(raw) {
    if (!raw) {
        return null;
    }

    if (Array.isArray(raw)) {
        const ids = raw
            .map(String)
            .map((id) => id.trim())
            .filter(Boolean);
        return ids.length > 0 ? ids : null;
    }

    if (typeof raw === 'string') {
        const ids = raw
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean);
        return ids.length > 0 ? ids : null;
    }

    return null;
}

/** Reserved: split public tips into live cup prize pools (not wired since personal-only DA/BMC flow). */
async function _allocateDonationToLivePrizePools(amount, currency, targetTournamentIds = null, meta = {}) {
    const usdAmount = normalizeDonationToUsd(amount, currency);
    const prizeShare = usdAmount * PUBLIC_DONATION_POOL_SHARE;
    const platformShare = usdAmount - prizeShare;
    if (prizeShare <= 0) {
        return { liveIds: [], sharePerTournament: 0, prizeShare: 0 };
    }

    const tournamentsSnap = await db.ref('tournaments/heroes3').once('value');
    const tournaments = tournamentsSnap.val() || {};
    let liveIds = Object.entries(tournaments)
        .filter(([, tournament]) => isFundableTournament(tournament))
        .map(([id]) => id);

    let usedExplicitTargets = false;
    if (Array.isArray(targetTournamentIds)) {
        usedExplicitTargets = true;
        if (targetTournamentIds.length === 0) {
            liveIds = [];
        } else {
            const targetSet = new Set(targetTournamentIds.map(String));
            liveIds = liveIds.filter((id) => targetSet.has(id));
        }
    } else {
        const parsedTargets = parseTargetTournamentIds(targetTournamentIds);
        if (parsedTargets) {
            usedExplicitTargets = true;
            const targetSet = new Set(parsedTargets);
            liveIds = liveIds.filter((id) => targetSet.has(id));
        }
    }

    if (liveIds.length === 0) {
        await db.ref('prizePoolFunding/unallocated').transaction((current) => (current || 0) + prizeShare);
        await recordPlatformShare(platformShare);
        console.log(
            usedExplicitTargets
                ? `No matching selected cups — stored $${prizeShare.toFixed(2)} in unallocated prize pool funding; platform $${platformShare.toFixed(2)}`
                : `No open cups — stored $${prizeShare.toFixed(2)} in unallocated prize pool funding; platform $${platformShare.toFixed(2)}`
        );
        return { liveIds: [], sharePerTournament: 0, prizeShare, unallocated: true };
    }

    const sharePerTournament = prizeShare / liveIds.length;
    const updates = {};
    for (const id of liveIds) {
        updates[`tournaments/heroes3/${id}/communityFundingUsd`] =
            admin.database.ServerValue.increment(sharePerTournament);
    }
    await db.ref().update(updates);
    await recordPlatformShare(platformShare);

    const historyBase = {
        type: 'donation',
        provider: meta.provider || 'donation',
        donorUsername: meta.donorUsername || null,
        userId: meta.userId || null,
        amountUsd: Math.round(sharePerTournament * 100) / 100,
        grossUsd: Math.round(usdAmount * 100) / 100,
        poolShareUsd: Math.round(prizeShare * 100) / 100,
        currency: currency || 'USD',
        splitAcross: liveIds.length,
        externalId: meta.externalId || null,
        targeted: usedExplicitTargets
    };
    await Promise.all(liveIds.map((id) => appendPrizePoolHistory(id, historyBase)));

    console.log(
        usedExplicitTargets
            ? `Allocated $${prizeShare.toFixed(2)} across ${liveIds.length} selected cup(s) ($${sharePerTournament.toFixed(2)} each); platform $${platformShare.toFixed(2)}`
            : `Allocated $${prizeShare.toFixed(2)} across ${liveIds.length} live cup(s) ($${sharePerTournament.toFixed(2)} each); platform $${platformShare.toFixed(2)}`
    );
    return { liveIds, sharePerTournament, prizeShare };
}

/** Profile donation tip name: donationNickname, with legacy daUsername / bmcUsername fallback. */
function getUserDonationNickname(user) {
    const primary = String(user?.donationNickname || '').trim();
    if (primary) {
        return primary;
    }
    const legacyDa = String(user?.daUsername || '').trim();
    if (legacyDa) {
        return legacyDa;
    }
    return String(user?.bmcUsername || '').trim();
}

function findUserEntryByDonationNickname(usersData, tipName) {
    const normalised = String(tipName || '')
        .trim()
        .toLowerCase();
    if (!normalised) {
        return null;
    }

    return (
        Object.entries(usersData || {}).find(([, user]) => {
            const donationName = getUserDonationNickname(user);
            return donationName && donationName.toLowerCase() === normalised;
        }) || null
    );
}

// ---------------------------------------------------------------------------
// Token helpers
// ---------------------------------------------------------------------------

async function getValidAccessToken() {
    const clientSecret = functions.config().donationalerts.client_secret;
    const tokenData = (await db.ref('daTokens').once('value')).val();

    if (!tokenData) {
        throw new Error('No tokens stored. Complete OAuth authorization first.');
    }

    // Still valid (5-minute buffer)
    if (tokenData.expires_at && Date.now() < tokenData.expires_at - 300000) {
        return tokenData.access_token;
    }

    // Refresh
    const resp = await fetch('https://www.donationalerts.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: tokenData.refresh_token,
            client_id: DA_CLIENT_ID,
            client_secret: clientSecret
        }).toString()
    });
    const refreshed = await resp.json();

    if (!refreshed.access_token) {
        throw new Error('Failed to refresh token: ' + JSON.stringify(refreshed));
    }

    await db.ref('daTokens').set({
        access_token: refreshed.access_token,
        refresh_token: refreshed.refresh_token || tokenData.refresh_token,
        expires_at: Date.now() + refreshed.expires_in * 1000
    });

    return refreshed.access_token;
}

async function recordDonorContribution(userId, amount, currency) {
    const usdAmount = normalizeDonationToUsd(amount, currency);
    if (usdAmount <= 0) {
        return;
    }

    await db.ref(`users/${userId}`).update({
        totalDonatedUsd: admin.database.ServerValue.increment(usdAmount),
        donationCount: admin.database.ServerValue.increment(1),
        lastDonationAt: new Date().toISOString()
    });
}

/**
 * Shared tip matching for DA / BMC (personal creator/site support only — no prize pool updates).
 * Credits supporter stats when donationNickname matches.
 */
async function processMatchedExternalDonation({
    provider,
    externalId,
    donorUsername,
    amount,
    currency,
    usersData,
    processedPath
}) {
    const processedRef = db.ref(processedPath);
    if ((await processedRef.once('value')).exists()) {
        return { status: 'already_processed' };
    }

    const parsedAmount = parseFloat(amount || 0);
    const tipName = String(donorUsername || '').trim();
    const tipCurrency = currency || 'USD';

    if (parsedAmount <= 0) {
        await processedRef.set({
            provider,
            donorUsername: tipName,
            amount: parsedAmount,
            reason: 'invalid_amount',
            processedAt: new Date().toISOString()
        });
        return { status: 'invalid_amount' };
    }

    const matchedEntry = findUserEntryByDonationNickname(usersData, tipName);

    if (!matchedEntry) {
        console.log(
            `${provider} tip ${externalId}: no supporter name matching "${tipName}" (personal support — no pool update)`
        );
        await processedRef.set({
            provider,
            donorUsername: tipName,
            amount: parsedAmount,
            currency: tipCurrency,
            reason: 'donation_nickname_not_linked',
            processedAt: new Date().toISOString()
        });
        return { status: 'unmatched' };
    }

    const [userId] = matchedEntry;

    try {
        await recordDonorContribution(userId, parsedAmount, tipCurrency);
    } catch (statsError) {
        console.error(`Supporter stats update failed for ${provider} tip ${externalId}:`, statsError.message);
    }

    await processedRef.set({
        provider,
        donorUsername: tipName,
        amount: parsedAmount,
        currency: tipCurrency,
        userId,
        processedAt: new Date().toISOString()
    });
    console.log(`Processed ${provider} personal support tip ${externalId} for "${tipName}"`);
    return { status: 'matched', userId };
}

async function processDonation(donation, usersData) {
    const donationId = String(donation.id);
    await processMatchedExternalDonation({
        provider: 'donationalerts',
        externalId: donationId,
        donorUsername: donation.username,
        amount: donation.amount,
        currency: donation.currency || 'UAH',
        usersData,
        processedPath: `processedDonations/${donationId}`
    });
}

function verifyBmcWebhookSignature(rawBody, secret, signature) {
    if (!secret || !signature || rawBody == null) {
        return false;
    }

    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const signatureBuf = Buffer.from(String(signature), 'utf8');
    if (expectedBuf.length !== signatureBuf.length) {
        return false;
    }

    return crypto.timingSafeEqual(expectedBuf, signatureBuf);
}

function pickFirstString(...candidates) {
    for (const value of candidates) {
        if (value == null) {
            continue;
        }
        const trimmed = String(value).trim();
        if (trimmed) {
            return trimmed;
        }
    }
    return '';
}

function pickFirstNumber(...candidates) {
    for (const value of candidates) {
        if (value == null || value === '') {
            continue;
        }
        const parsed = parseFloat(value);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }
    return 0;
}

/** Best-effort parse of BMC donation.created data (schema varies; verify with a test event). */
function parseBmcDonationPayload(event) {
    const data = event?.data || {};
    const supporter = data.supporter && typeof data.supporter === 'object' ? data.supporter : null;

    const donorUsername = pickFirstString(
        data.supporter_name,
        data.payer_name,
        data.coffee_payer_name,
        data.name,
        supporter?.name,
        supporter?.supporter_name,
        data.supporter_email
    );

    const amount = pickFirstNumber(
        data.amount,
        data.support_coffee_price,
        data.total_amount,
        data.amount_gross,
        data.usd_amount,
        data.coffee_amount
    );

    const currency = pickFirstString(data.currency, data.support_currency, data.currency_code, 'USD');

    const externalId = pickFirstString(
        event?.event_id,
        data.support_id,
        data.donation_id,
        data.coffee_id,
        data.id,
        data.object_id
    );

    return { donorUsername, amount, currency, externalId };
}

// ---------------------------------------------------------------------------
// oauthCallback — one-time HTTP function to complete OAuth authorization.
//
// 1. In the DA OAuth app settings, set redirect URI to this function's URL.
// 2. Visit the auth URL (see README / deploy output) to authorize.
// 3. DA redirects here; tokens are stored in Firebase and polling begins.
// ---------------------------------------------------------------------------
exports.oauthCallback = functions.https.onRequest(async (req, res) => {
    const code = req.query.code;
    if (!code) {
        return res.status(400).send('Missing code parameter');
    }

    const clientSecret = functions.config().donationalerts.client_secret;

    const resp = await fetch('https://www.donationalerts.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: DA_CLIENT_ID,
            client_secret: clientSecret,
            redirect_uri: OAUTH_CALLBACK_URL,
            code
        }).toString()
    });
    const tokenResponse = await resp.json();

    if (!tokenResponse.access_token) {
        return res.status(500).send('Failed to get token: ' + JSON.stringify(tokenResponse));
    }

    await db.ref('daTokens').set({
        access_token: tokenResponse.access_token,
        refresh_token: tokenResponse.refresh_token,
        expires_at: Date.now() + tokenResponse.expires_in * 1000
    });

    res.send(
        '✅ Authorization successful! Tokens stored. You can close this tab — donations will now be checked every 5 minutes automatically.'
    );
});

// ---------------------------------------------------------------------------
// pollDonations — scheduled every 5 minutes. Matches tip name to users.donationNickname
// (legacy: daUsername). Credits personal supporter stats only (no prize pool updates).
// ---------------------------------------------------------------------------
exports.pollDonations = functions.pubsub.schedule('every 5 minutes').onRun(async () => {
    let accessToken;
    try {
        accessToken = await getValidAccessToken();
    } catch (e) {
        console.error('Cannot get access token:', e.message);
        return null;
    }

    const resp = await fetch('https://www.donationalerts.com/api/v1/alerts/donations?page=1', {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    const data = await resp.json();

    if (!data.data) {
        console.error('Unexpected DA API response:', JSON.stringify(data));
        return null;
    }

    const usersSnapshot = await db.ref('users').once('value');
    const usersData = usersSnapshot.val();
    if (!usersData) {
        return null;
    }

    for (const donation of data.data) {
        await processDonation(donation, usersData);
    }

    return null;
});

exports.debugDonations = functions.https.onRequest(async (req, res) => {
    let accessToken;
    try {
        accessToken = await getValidAccessToken();
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }

    const daResp = await fetch('https://www.donationalerts.com/api/v1/alerts/donations?page=1', {
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    const data = await daResp.json();

    // Also show what nicknames are in the DB
    const usersSnapshot = await db.ref('users').once('value');
    const usersData = usersSnapshot.val() || {};
    const nicknames = Object.values(usersData)
        .map((u) => u.enteredNickname)
        .filter(Boolean);

    const processedSnap = await db.ref('processedDonations').once('value');
    const processed = Object.keys(processedSnap.val() || {});

    return res.json({
        latestDonations: (data.data || []).slice(0, 5).map((d) => ({
            id: d.id,
            amount: d.amount,
            currency: d.currency,
            message: d.message,
            username: d.username,
            alreadyProcessed: processed.includes(String(d.id))
        })),
        dbNicknames: nicknames
    });
});

// ---------------------------------------------------------------------------
// bmcWebhook — Buy Me a Coffee POSTs here (donation.created).
// Verify x-signature-sha256, then match tip name → users.donationNickname.
// Register: https://us-central1-test-prod-app-81915.cloudfunctions.net/bmcWebhook
// Config: firebase functions:config:set bmc.webhook_secret="..."
// ---------------------------------------------------------------------------
exports.bmcWebhook = functions.https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
        return res.status(405).send('Method Not Allowed');
    }

    const webhookSecret = functions.config().bmc?.webhook_secret || '';
    const signature = req.headers['x-signature-sha256'];
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));

    if (!verifyBmcWebhookSignature(rawBody, webhookSecret, signature)) {
        console.error('BMC webhook signature verification failed');
        return res.status(401).send('Invalid signature');
    }

    const event = typeof req.body === 'object' && req.body ? req.body : {};
    const eventType = String(event.type || '');

    if (eventType && eventType !== 'donation.created') {
        return res.status(200).send('ignored');
    }

    const { donorUsername, amount, currency, externalId } = parseBmcDonationPayload(event);
    if (!externalId) {
        console.error('BMC webhook missing event/donation id:', JSON.stringify(event).slice(0, 500));
        return res.status(400).send('Missing event id');
    }

    try {
        const usersSnapshot = await db.ref('users').once('value');
        const usersData = usersSnapshot.val() || {};
        await processMatchedExternalDonation({
            provider: 'bmc',
            externalId: String(externalId),
            donorUsername,
            amount,
            currency,
            usersData,
            processedPath: `processedBmcDonations/${externalId}`
        });
    } catch (error) {
        console.error(`BMC webhook processing failed for ${externalId}:`, error.message);
        return res.status(500).send('processing failed');
    }

    return res.status(200).send('ok');
});

// Stripe checkout, confirm, and webhook handlers removed.

const { createPolarWebhookHandler } = require('./polarWebhook');

// ---------------------------------------------------------------------------
// polarWebhook — Host SaaS passes & Pro subscription (Polar MoR).
// Register in Polar dashboard (Settings → Webhooks):
// https://us-central1-test-prod-app-81915.cloudfunctions.net/polarWebhook
// Config:
//   firebase functions:config:set polar.webhook_secret="whsec_..." \
//     polar.product_standard_10="..." polar.product_all_access_20="..." polar.product_pro_49="..." \
//     polar.customer_portal_url="https://..."
// Checkout links pass customer_external_id=<firebase uid>
// ---------------------------------------------------------------------------
exports.polarWebhook = functions.https.onRequest(createPolarWebhookHandler(db));

const { createTwitchEventSubHandler } = require('./twitchEventSub');

// ---------------------------------------------------------------------------
// twitchEventSub — Twitch EventSub webhooks (stream.online / stream.offline).
// Register subscriptions with: node scripts/twitch-subscribe.js --callback <URL> --login <name>
// Callback URL:
// https://us-central1-test-prod-app-81915.cloudfunctions.net/twitchEventSub
// Config:
//   firebase functions:config:set twitch.client_id="..." twitch.client_secret="..." \
//     twitch.webhook_secret="..." twitch.discord_webhook_url="https://discord.com/api/webhooks/..."
// Local functions/.env: TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET, TWITCH_WEBHOOK_SECRET, DISCORD_WEBHOOK_URL
// ---------------------------------------------------------------------------
exports.twitchEventSub = functions.https.onRequest(createTwitchEventSubHandler(db));


// ---------------------------------------------------------------------------
// Country detection from login IP (ISO 3166-1 alpha-2 only; IP is not stored)
// ---------------------------------------------------------------------------

function getRequestIp(context) {
    const req = context?.rawRequest;
    if (!req) {
        return null;
    }

    const forwarded = req.headers?.['x-forwarded-for'];
    if (forwarded) {
        return String(forwarded).split(',')[0].trim();
    }

    return req.socket?.remoteAddress || req.connection?.remoteAddress || null;
}

function isPrivateIp(ip) {
    if (!ip) {
        return true;
    }

    if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') {
        return true;
    }

    if (ip.startsWith('10.') || ip.startsWith('192.168.')) {
        return true;
    }

    const match = /^172\.(\d+)\./.exec(ip);
    if (match) {
        const secondOctet = Number(match[1]);
        if (secondOctet >= 16 && secondOctet <= 31) {
            return true;
        }
    }

    return false;
}

async function resolveCountryFromIp(ip) {
    if (isPrivateIp(ip)) {
        return null;
    }

    try {
        const response = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,countryCode`, {
            signal: AbortSignal.timeout(4000)
        });
        const data = await response.json();

        if (data.status === 'success' && data.countryCode) {
            return String(data.countryCode).toUpperCase();
        }
    } catch (error) {
        console.warn('Country lookup failed:', error.message);
    }

    return null;
}

async function applyCountryFromLogin(dbUserId, existingUser, context) {
    if (existingUser?.countryCodeSource === 'manual') {
        return;
    }

    const detected = await resolveCountryFromIp(getRequestIp(context));
    if (!detected) {
        return;
    }

    await db.ref(`users/${dbUserId}`).update({
        countryCode: detected,
        countryCodeSource: 'ip',
        countryCodeUpdatedAt: new Date().toISOString()
    });
}

// ---------------------------------------------------------------------------
// twitchAuth — exchanges a Twitch OAuth authorization code for a Firebase
// custom token. Called from the React frontend after Twitch redirects back.
// ---------------------------------------------------------------------------
// hotameta.com proxies
// ---------------------------------------------------------------------------
const https = require('https');

// Identify ourselves to the upstream API. Anonymous no-UA traffic is hard
// for them to attribute (or contact anyone about); a self-identifying UA is
// the convention their other integrations follow.
const HOTAMETA_UA = 'vkgaming/1.0 (+https://github.com/kononiaka/vkgaming)';

// Shared lookups (summary, factions, leaderboard) return the same data for
// every visitor, so cache them per function instance for a minute. Keyed by
// path, so different query strings never collide.
const hotametaCache = new Map();
const HOTAMETA_CACHE_MS = 60 * 1000;

function fetchHotametaJson(path, { cacheMs = 0 } = {}) {
    if (cacheMs) {
        const cached = hotametaCache.get(path);
        if (cached && Date.now() - cached.at < cacheMs) {
            return Promise.resolve(cached.data);
        }
    }
    const url = `https://hotameta.com/api/${path}`;
    return new Promise((resolve, reject) => {
        https
            .get(url, { headers: { 'User-Agent': HOTAMETA_UA } }, (res) => {
                let body = '';
                res.on('data', (chunk) => {
                    body += chunk;
                });
                res.on('end', () => {
                    if (res.statusCode !== 200) {
                        // A 429 or 5xx body is an error page, not JSON —
                        // surface the status instead of a parse error.
                        const code =
                            res.statusCode === 404
                                ? 'not-found'
                                : res.statusCode === 429
                                  ? 'resource-exhausted'
                                  : 'unavailable';
                        reject(
                            new functions.https.HttpsError(code, `hotameta responded ${res.statusCode} for ${path}`)
                        );
                        return;
                    }
                    try {
                        const data = JSON.parse(body);
                        if (cacheMs) {
                            hotametaCache.set(path, { at: Date.now(), data });
                        }
                        resolve(data);
                    } catch (e) {
                        reject(new functions.https.HttpsError('internal', 'Failed to parse hotameta response'));
                    }
                });
            })
            .on('error', (err) => {
                reject(new functions.https.HttpsError('internal', err.message));
            });
    });
}

exports.hotaSearch = functions.https.onCall(async (data) => {
    const { query } = data;
    if (!query || typeof query !== 'string' || query.trim().length < 2) {
        throw new functions.https.HttpsError('invalid-argument', 'query must be at least 2 characters');
    }
    const results = await fetchHotametaJson(`search?q=${encodeURIComponent(query.trim())}`);
    return { results };
});

exports.hotaSummary = functions.https.onCall(async () => {
    const summary = await fetchHotametaJson('summary', { cacheMs: HOTAMETA_CACHE_MS });
    return { summary };
});

exports.hotaFactions = functions.https.onCall(async () => {
    // Bulk ranked stats (win rate, pick rate, games). The /factions list endpoint
    // is town metadata only and does not include these fields.
    const { factions: list } = await fetchHotametaJson('factions/stats', {
        cacheMs: HOTAMETA_CACHE_MS
    });
    return { factions: list || [] };
});

exports.hotaPlayer = functions.https.onCall(async (data) => {
    const playerId = Number(data?.playerId);
    if (!Number.isInteger(playerId) || playerId <= 0) {
        throw new functions.https.HttpsError('invalid-argument', 'playerId must be a positive integer');
    }
    const player = await fetchHotametaJson(`player/${playerId}`);
    return { player };
});

exports.hotaPlayerMatches = functions.https.onCall(async (data) => {
    const playerId = Number(data?.playerId);
    if (!Number.isInteger(playerId) || playerId <= 0) {
        throw new functions.https.HttpsError('invalid-argument', 'playerId must be a positive integer');
    }

    const limit = Math.min(Math.max(Number(data?.limit) || 50, 1), 100);
    let path = `player/${playerId}/matches?limit=${limit}`;

    if (data?.heroId != null && Number.isInteger(Number(data.heroId))) {
        path += `&hero_id=${Number(data.heroId)}`;
    }

    const matches = await fetchHotametaJson(path);
    return { matches: Array.isArray(matches) ? matches : [] };
});

exports.hotaLeaderboard = functions.https.onCall(async (data) => {
    const limit = Math.min(Math.max(Number(data?.limit) || 100, 1), 500);
    const leaderboard = await fetchHotametaJson(`leaderboard?limit=${limit}`, {
        cacheMs: HOTAMETA_CACHE_MS
    });
    return { leaderboard: Array.isArray(leaderboard) ? leaderboard : [] };
});

exports.hotaWinProb = functions.https.onCall(async (data) => {
    const player1 = typeof data?.player1 === 'string' ? data.player1.trim() : '';
    const player2 = typeof data?.player2 === 'string' ? data.player2.trim() : '';
    if (player1.length < 2 || player2.length < 2) {
        throw new functions.https.HttpsError('invalid-argument', 'player1 and player2 must be at least 2 characters');
    }

    const path = `h2h/${encodeURIComponent(player1)}/${encodeURIComponent(player2)}/winprob`;
    const winprob = await fetchHotametaJson(path);
    return { winprob };
});

const { GoogleAuth } = require('google-auth-library');

const FIREBASE_PROJECT_ID = process.env.GCLOUD_PROJECT || 'test-prod-app-81915';

async function getGoogleAccessToken(scopes) {
    const auth = new GoogleAuth({ scopes });
    const client = await auth.getClient();
    const accessTokenResponse = await client.getAccessToken();
    const token = accessTokenResponse.token;

    if (!token) {
        throw new Error('Failed to obtain Google access token');
    }

    return token;
}

function getUidFromIdToken(idToken) {
    if (!idToken) {
        return null;
    }

    try {
        const payload = idToken.split('.')[1];
        const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
        const decoded = JSON.parse(Buffer.from(normalized, 'base64').toString('utf8'));
        return decoded.user_id || decoded.sub || null;
    } catch {
        return null;
    }
}

async function exchangeCustomTokenForSession(customToken) {
    const accessToken = await getGoogleAccessToken(['https://www.googleapis.com/auth/identitytoolkit']);
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
            'X-Goog-User-Project': FIREBASE_PROJECT_ID
        },
        body: JSON.stringify({ token: customToken, returnSecureToken: true })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = payload?.error?.message || `Firebase sign-in failed (${response.status})`;
        throw new Error(message);
    }

    return {
        idToken: payload.idToken,
        refreshToken: payload.refreshToken,
        localId: payload.localId || getUidFromIdToken(payload.idToken)
    };
}

async function refreshFirebaseSession(refreshToken) {
    const accessToken = await getGoogleAccessToken(['https://www.googleapis.com/auth/securetoken']);

    const response = await fetch('https://securetoken.googleapis.com/v1/token', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Bearer ${accessToken}`,
            'X-Goog-User-Project': FIREBASE_PROJECT_ID
        },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: refreshToken
        })
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        const message = payload?.error?.message || 'Token refresh failed';
        throw new Error(message);
    }

    return {
        idToken: payload.id_token,
        refreshToken: payload.refresh_token || refreshToken
    };
}

exports.refreshAuthToken = functions.https.onCall(async (data) => {
    const refreshToken = String(data?.refreshToken || '').trim();
    if (!refreshToken) {
        throw new functions.https.HttpsError('invalid-argument', 'refreshToken is required');
    }

    try {
        return await refreshFirebaseSession(refreshToken);
    } catch (error) {
        console.error('refreshAuthToken failed:', error);
        throw new functions.https.HttpsError('internal', error.message || 'Token refresh failed');
    }
});

const normalizeAuthEmail = (email) =>
    String(email || '')
        .trim()
        .toLowerCase();

const findUserByEmail = (usersData, email) => {
    const normalised = normalizeAuthEmail(email);
    if (!normalised) {
        return null;
    }

    for (const [id, user] of Object.entries(usersData || {})) {
        if (user?.enteredEmail && String(user.enteredEmail).trim().toLowerCase() === normalised) {
            return { id, user };
        }
    }

    return null;
};

/**
 * One OAuth provider per email: Twitch accounts cannot sign in with YouTube and vice versa.
 * Returning users matched by provider id are always allowed.
 */
const assertSingleOAuthProviderPerEmail = ({ usersData, email, provider, matchedByProviderId }) => {
    if (matchedByProviderId) {
        return;
    }

    const hit = findUserByEmail(usersData, email);
    if (!hit) {
        return;
    }

    const { user } = hit;
    const isYouTubeAccount = Boolean(user.youtubeId) || user.authProvider === 'youtube';
    const isTwitchAccount = Boolean(user.twitchId) || user.authProvider === 'twitch';

    if (provider === 'twitch' && isYouTubeAccount) {
        throw new functions.https.HttpsError(
            'already-exists',
            'This email is already registered with YouTube. Please sign in with YouTube.'
        );
    }

    if (provider === 'youtube' && isTwitchAccount) {
        throw new functions.https.HttpsError(
            'already-exists',
            'This email is already registered with Twitch. Please sign in with Twitch.'
        );
    }
};

//
// Required Firebase config:
//   firebase functions:config:set twitch.client_id="..." twitch.client_secret="..."
//
// Request body: { "data": { "code": "...", "redirectUri": "..." } }
// Response:     { "result": { "idToken", "refreshToken", "localId", "displayName", "profileImageUrl", "dbUserId" } }
// ---------------------------------------------------------------------------
exports.twitchAuth = functions.https.onCall(async (data, context) => {
    try {
        const { code, redirectUri } = data;

        if (!code || !redirectUri) {
            throw new functions.https.HttpsError('invalid-argument', 'code and redirectUri are required');
        }

        const twitchConfig = functions.config().twitch || {};
        const clientId = twitchConfig.client_id;
        const clientSecret = twitchConfig.client_secret;

        if (!clientId || !clientSecret) {
            console.error(
                'Twitch OAuth config is missing. Set functions config twitch.client_id and twitch.client_secret.'
            );
            throw new functions.https.HttpsError(
                'failed-precondition',
                'Twitch OAuth is not configured on the server.'
            );
        }

        // 1. Exchange authorization code for Twitch access token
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

        if (!tokenData.access_token) {
            console.error('Twitch token exchange failed:', JSON.stringify(tokenData));
            throw new functions.https.HttpsError('unauthenticated', 'Failed to exchange Twitch code for token');
        }

        // 2. Fetch Twitch user profile
        const userRes = await fetch('https://api.twitch.tv/helix/users', {
            headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
                'Client-Id': clientId
            }
        });
        const userData = await userRes.json();

        if (!userData.data || userData.data.length === 0) {
            throw new functions.https.HttpsError('unauthenticated', 'Failed to retrieve Twitch user info');
        }

        const twitchUser = userData.data[0];
        const twitchId = twitchUser.id;
        const displayName = twitchUser.display_name;
        const profileImageUrl = twitchUser.profile_image_url || '';
        const email = twitchUser.email || '';

        // 3. Find or create user record in Firebase Realtime DB
        const usersSnap = await db.ref('users').once('value');
        const usersData = usersSnap.val() || {};

        let dbUserId = null;
        for (const [id, user] of Object.entries(usersData)) {
            if (user.twitchId === twitchId) {
                dbUserId = id;
                break;
            }
        }
        const existingUser = dbUserId ? usersData[dbUserId] || null : null;

        assertSingleOAuthProviderPerEmail({
            usersData,
            email,
            provider: 'twitch',
            matchedByProviderId: Boolean(dbUserId)
        });

        const twitchProfileUrl = `https://twitch.tv/${twitchUser.login}`;

        if (!dbUserId) {
            // New user — check that display name is not already taken by email/password account
            const nameTaken = Object.values(usersData).some(
                (u) => u.enteredNickname && u.enteredNickname.toLowerCase() === displayName.toLowerCase()
            );
            const nickname = nameTaken ? `${displayName}_twitch` : displayName;

            const now = new Date();
            const detectedCountry = await resolveCountryFromIp(getRequestIp(context));
            const newUserRef = db.ref('users').push();
            dbUserId = newUserRef.key;
            const newUser = {
                enteredNickname: nickname,
                enteredEmail: email,
                twitchId,
                twitchDisplayName: displayName,
                twitch: twitchProfileUrl,
                profileImageUrl,
                authProvider: 'twitch',
                gamesPlayed: { heroes3: { loses: 0, wins: 0 } },
                prizes: [],
                ratings: 0,
                stars: 0.5,
                avatar: profileImageUrl || null,
                totalPrize: 0,
                totalDonatedUsd: 0,
                donationCount: 0,
                registeredAt: now.toISOString()
            };

            if (detectedCountry) {
                newUser.countryCode = detectedCountry;
                newUser.countryCodeSource = 'ip';
                newUser.countryCodeUpdatedAt = now.toISOString();
            }

            await newUserRef.set(newUser);
        } else {
            // Existing user — refresh their Twitch profile info
            const updates = {
                twitchDisplayName: displayName,
                twitch: twitchProfileUrl,
                profileImageUrl,
                lastTwitchLogin: new Date().toISOString(),
                authProvider: 'twitch'
            };
            if ((!existingUser || !existingUser.avatar) && profileImageUrl) {
                updates.avatar = profileImageUrl;
            }
            await db.ref(`users/${dbUserId}`).update(updates);
            await applyCountryFromLogin(dbUserId, existingUser, context);
        }

        // Fetch the stored nickname (may differ from displayName for existing users)
        const storedNicknameSnap = await db.ref(`users/${dbUserId}/enteredNickname`).once('value');
        const storedNickname = storedNicknameSnap.val() || displayName;

        // 4. Create Firebase custom token — UID is "twitch:<twitchId>"
        const firebaseUid = `twitch:${twitchId}`;
        const customToken = await admin.auth().createCustomToken(firebaseUid, {
            twitchId,
            displayName,
            dbUserId
        });

        const session = await exchangeCustomTokenForSession(customToken);

        return {
            idToken: session.idToken,
            refreshToken: session.refreshToken,
            localId: session.localId,
            displayName: storedNickname,
            profileImageUrl,
            dbUserId
        };
    } catch (err) {
        console.error('twitchAuth failed:', err);
        if (err instanceof functions.https.HttpsError) {
            throw err;
        }
        throw new functions.https.HttpsError('internal', err.message || 'Twitch auth failed');
    }
});

function buildYouTubeProfileUrl(channelId, customUrl) {
    const handle = String(customUrl || '').trim();
    if (handle) {
        const withAt = handle.startsWith('@') ? handle : `@${handle}`;
        // Older custom URLs are path segments without @ (e.g. c/Name) — prefer channel id when unsure.
        if (handle.startsWith('@') || /^[A-Za-z0-9._-]+$/.test(handle)) {
            return `https://www.youtube.com/${withAt}`;
        }
    }
    return `https://www.youtube.com/channel/${channelId}`;
}

//
// Required Firebase config:
//   firebase functions:config:set youtube.client_id="..." youtube.client_secret="..."
//
// Request body: { "data": { "code": "...", "redirectUri": "..." } }
// Response:     { "result": { "idToken", "refreshToken", "localId", "displayName", "profileImageUrl", "dbUserId" } }
// ---------------------------------------------------------------------------
exports.youtubeAuth = functions.https.onCall(async (data, context) => {
    try {
        const { code, redirectUri } = data;

        if (!code || !redirectUri) {
            throw new functions.https.HttpsError('invalid-argument', 'code and redirectUri are required');
        }

        const youtubeConfig = functions.config().youtube || {};
        const clientId = youtubeConfig.client_id;
        const clientSecret = youtubeConfig.client_secret;

        if (!clientId || !clientSecret) {
            console.error(
                'YouTube OAuth config is missing. Set functions config youtube.client_id and youtube.client_secret.'
            );
            throw new functions.https.HttpsError(
                'failed-precondition',
                'YouTube OAuth is not configured on the server.'
            );
        }

        // 1. Exchange authorization code for Google access token
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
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

        if (!tokenData.access_token) {
            console.error('YouTube token exchange failed:', JSON.stringify(tokenData));
            throw new functions.https.HttpsError('unauthenticated', 'Failed to exchange YouTube code for token');
        }

        const grantedScope = String(tokenData.scope || '');
        const hasYouTubeScope =
            grantedScope.includes('youtube.readonly') ||
            grantedScope.includes('youtube.force-ssl') ||
            grantedScope.includes('/auth/youtube');

        // 2. Fetch Google profile (email) + YouTube channel
        const [userInfoRes, channelRes] = await Promise.all([
            fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` }
            }),
            fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
                headers: { Authorization: `Bearer ${tokenData.access_token}` }
            })
        ]);

        const userInfo = await userInfoRes.json().catch(() => ({}));
        const channelData = await channelRes.json().catch(() => ({}));

        if (!channelData.items || channelData.items.length === 0) {
            console.error('YouTube channel lookup failed:', {
                hasYouTubeScope,
                grantedScope,
                channelData
            });

            const apiMessage = channelData?.error?.message || channelData?.error?.errors?.[0]?.reason;
            if (apiMessage) {
                throw new functions.https.HttpsError('failed-precondition', `YouTube API error: ${apiMessage}`);
            }

            if (!hasYouTubeScope) {
                throw new functions.https.HttpsError(
                    'failed-precondition',
                    'YouTube permission was not granted. Add the YouTube Data API scope in Google Auth Platform → Data Access, then try again and allow YouTube access.'
                );
            }

            throw new functions.https.HttpsError(
                'failed-precondition',
                'No YouTube channel on this Google account. Sign in with the Google account that owns the channel (Brand Accounts must be selected), or open youtube.com with that account and create/link a channel.'
            );
        }

        const channel = channelData.items[0];
        const youtubeId = channel.id;
        const snippet = channel.snippet || {};
        const displayName = snippet.title || userInfo.name || 'YouTube Player';
        const profileImageUrl =
            snippet.thumbnails?.high?.url ||
            snippet.thumbnails?.medium?.url ||
            snippet.thumbnails?.default?.url ||
            userInfo.picture ||
            '';
        const email = userInfo.email || '';
        const youtubeProfileUrl = buildYouTubeProfileUrl(youtubeId, snippet.customUrl);

        // 3. Find or create user record in Firebase Realtime DB
        const usersSnap = await db.ref('users').once('value');
        const usersData = usersSnap.val() || {};

        let dbUserId = null;
        for (const [id, user] of Object.entries(usersData)) {
            if (user.youtubeId === youtubeId) {
                dbUserId = id;
                break;
            }
        }
        const existingUser = dbUserId ? usersData[dbUserId] || null : null;

        assertSingleOAuthProviderPerEmail({
            usersData,
            email,
            provider: 'youtube',
            matchedByProviderId: Boolean(dbUserId)
        });

        if (!dbUserId) {
            const nameTaken = Object.values(usersData).some(
                (u) => u.enteredNickname && u.enteredNickname.toLowerCase() === displayName.toLowerCase()
            );
            const nickname = nameTaken ? `${displayName}_yt` : displayName;

            const now = new Date();
            const detectedCountry = await resolveCountryFromIp(getRequestIp(context));
            const newUserRef = db.ref('users').push();
            dbUserId = newUserRef.key;
            const newUser = {
                enteredNickname: nickname,
                enteredEmail: email,
                youtubeId,
                youtubeDisplayName: displayName,
                youtube: youtubeProfileUrl,
                profileImageUrl,
                authProvider: 'youtube',
                gamesPlayed: { heroes3: { loses: 0, wins: 0 } },
                prizes: [],
                ratings: 0,
                stars: 0.5,
                avatar: profileImageUrl || null,
                totalPrize: 0,
                totalDonatedUsd: 0,
                donationCount: 0,
                registeredAt: now.toISOString()
            };

            if (detectedCountry) {
                newUser.countryCode = detectedCountry;
                newUser.countryCodeSource = 'ip';
                newUser.countryCodeUpdatedAt = now.toISOString();
            }

            await newUserRef.set(newUser);
        } else {
            const updates = {
                youtubeDisplayName: displayName,
                youtube: youtubeProfileUrl,
                profileImageUrl,
                lastYouTubeLogin: new Date().toISOString(),
                authProvider: 'youtube'
            };
            if ((!existingUser || !existingUser.avatar) && profileImageUrl) {
                updates.avatar = profileImageUrl;
            }
            if (email && (!existingUser || !existingUser.enteredEmail)) {
                updates.enteredEmail = email;
            }
            await db.ref(`users/${dbUserId}`).update(updates);
            await applyCountryFromLogin(dbUserId, existingUser, context);
        }

        const storedNicknameSnap = await db.ref(`users/${dbUserId}/enteredNickname`).once('value');
        const storedNickname = storedNicknameSnap.val() || displayName;

        // 4. Create Firebase custom token — UID is "youtube:<youtubeId>"
        const firebaseUid = `youtube:${youtubeId}`;
        const customToken = await admin.auth().createCustomToken(firebaseUid, {
            youtubeId,
            displayName,
            dbUserId
        });

        const session = await exchangeCustomTokenForSession(customToken);

        return {
            idToken: session.idToken,
            refreshToken: session.refreshToken,
            localId: session.localId,
            displayName: storedNickname,
            profileImageUrl,
            dbUserId
        };
    } catch (err) {
        console.error('youtubeAuth failed:', err);
        if (err instanceof functions.https.HttpsError) {
            throw err;
        }
        throw new functions.https.HttpsError('internal', err.message || 'YouTube auth failed');
    }
});

async function getTwitchAppAccessToken() {
    const twitchConfig = functions.config().twitch || {};
    const clientId = twitchConfig.client_id;
    const clientSecret = twitchConfig.client_secret;

    if (!clientId || !clientSecret) {
        return null;
    }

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
    return tokenData.access_token || null;
}

// ---------------------------------------------------------------------------
// twitchStreamStatus — returns Twitch logins that are currently live
// Request body: { "data": { "logins": ["player1", "player2"] } }
// Response:     { "result": { "liveLogins": ["player1"] } }
// ---------------------------------------------------------------------------
exports.twitchStreamStatus = functions.https.onCall(async (data) => {
    const logins = Array.isArray(data?.logins)
        ? [
              ...new Set(
                  data.logins
                      .map((login) =>
                          String(login || '')
                              .trim()
                              .toLowerCase()
                      )
                      .filter(Boolean)
              )
          ]
        : [];

    if (logins.length === 0) {
        return { liveLogins: [] };
    }

    const clientId = functions.config().twitch?.client_id;
    const accessToken = await getTwitchAppAccessToken();

    if (!clientId || !accessToken) {
        return { liveLogins: [] };
    }

    const liveLogins = [];

    for (let index = 0; index < logins.length; index += 100) {
        const chunk = logins.slice(index, index + 100);
        const params = new URLSearchParams();
        chunk.forEach((login) => params.append('user_login', login));

        const streamRes = await fetch(`https://api.twitch.tv/helix/streams?${params.toString()}`, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Client-Id': clientId
            }
        });
        const streamData = await streamRes.json();

        (streamData.data || []).forEach((stream) => {
            if (stream.user_login) {
                liveLogins.push(String(stream.user_login).toLowerCase());
            }
        });
    }

    return { liveLogins };
});

// ---------------------------------------------------------------------------
// deleteAccount — removes Firebase Auth user + RTDB profile (own account only)
// Callable with Authorization: Bearer <idToken>
// Request body: { "data": { "confirmNickname": "exact lobby nick" } }
// ---------------------------------------------------------------------------
async function resolveDbUserId(decodedToken) {
    if (decodedToken.dbUserId) {
        return decodedToken.dbUserId;
    }

    const usersSnap = await db.ref('users').once('value');
    const usersData = usersSnap.val() || {};
    const uid = decodedToken.uid;

    if (uid.startsWith('twitch:')) {
        const twitchId = uid.slice('twitch:'.length);
        for (const [id, user] of Object.entries(usersData)) {
            if (user?.twitchId === twitchId) {
                return id;
            }
        }
    }

    if (uid.startsWith('youtube:')) {
        const youtubeId = uid.slice('youtube:'.length);
        for (const [id, user] of Object.entries(usersData)) {
            if (user?.youtubeId === youtubeId) {
                return id;
            }
        }
    }

    const email = decodedToken.email;
    if (email) {
        const normalised = email.toLowerCase();
        for (const [id, user] of Object.entries(usersData)) {
            if (user?.enteredEmail && user.enteredEmail.toLowerCase() === normalised) {
                return id;
            }
        }
    }

    return null;
}

async function removeUserFromOpenTournaments(nickname) {
    const snap = await db.ref('tournaments/heroes3').once('value');
    const tournaments = snap.val() || {};
    const updates = {};

    for (const [tourId, tour] of Object.entries(tournaments)) {
        const status = tour?.status;
        if (status === 'finished') {
            continue;
        }
        const players = tour?.players || {};
        for (const [playerKey, player] of Object.entries(players)) {
            if (player?.name === nickname) {
                updates[`tournaments/heroes3/${tourId}/players/${playerKey}`] = null;
            }
        }
    }

    if (Object.keys(updates).length > 0) {
        await db.ref().update(updates);
    }
}

exports.deleteAccount = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
        throw new functions.https.HttpsError('unauthenticated', 'You must be logged in.');
    }

    const confirmNickname = (data?.confirmNickname || '').trim();
    if (!confirmNickname) {
        throw new functions.https.HttpsError('invalid-argument', 'confirmNickname is required.');
    }

    const uid = context.auth.uid;
    const decodedToken = context.auth.token;
    const dbUserId = await resolveDbUserId(decodedToken);

    if (!dbUserId) {
        throw new functions.https.HttpsError('not-found', 'User profile not found.');
    }

    const userSnap = await db.ref(`users/${dbUserId}`).once('value');
    const userData = userSnap.val();

    if (!userData) {
        throw new functions.https.HttpsError('not-found', 'User profile not found.');
    }

    if (userData.enteredNickname !== confirmNickname) {
        throw new functions.https.HttpsError('invalid-argument', 'Nickname confirmation does not match your account.');
    }

    try {
        await removeUserFromOpenTournaments(userData.enteredNickname);
        await db.ref(`users/${dbUserId}`).remove();
        await db.ref(`meta/admins/${uid}`).remove();
        await admin.auth().deleteUser(uid);
        return { deleted: true };
    } catch (err) {
        console.error('deleteAccount failed:', err);
        throw new functions.https.HttpsError('internal', err.message || 'Account deletion failed.');
    }
});

exports.reportBug = functions.https.onCall(async (data, _context) => {
    const summary = String(data?.summary || '').trim();
    const description = String(data?.description || '').trim();
    const steps = String(data?.steps || '').trim();
    const pageUrl = String(data?.pageUrl || '').trim();
    const userAgent = String(data?.userAgent || '').trim();
    const screenSize = String(data?.screenSize || '').trim();
    const reporterNickname = String(data?.reporterNickname || '').trim();
    const reporterUid = String(data?.reporterUid || '').trim();
    const severity = String(data?.severity || 'normal').trim();
    const source =
        String(data?.source || 'web')
            .trim()
            .slice(0, 32) || 'web';
    const tournamentId =
        String(data?.tournamentId || '')
            .trim()
            .slice(0, 64) || null;
    const matchId =
        String(data?.matchId || '')
            .trim()
            .slice(0, 64) || null;
    const screenshotUrl =
        String(data?.screenshotUrl || '')
            .trim()
            .slice(0, 500) || null;
    const pageHash =
        String(data?.pageHash || '')
            .trim()
            .slice(0, 200) || null;
    const clientTimestamp =
        String(data?.clientTimestamp || '')
            .trim()
            .slice(0, 40) || null;
    const viewModeRaw = String(data?.viewMode || '')
        .trim()
        .toUpperCase();
    const viewMode = viewModeRaw === 'DEMO' || viewModeRaw === 'LIVE' ? viewModeRaw : null;
    const strictCastlePick = data?.strictCastlePick === true ? true : data?.strictCastlePick === false ? false : null;

    const allowedSeverity = new Set(['low', 'normal', 'high']);
    if (!allowedSeverity.has(severity)) {
        throw new functions.https.HttpsError('invalid-argument', 'Invalid severity value');
    }

    const isPilotReport = source === 'pilot_hota';

    if (summary.length < 5 || summary.length > 160) {
        throw new functions.https.HttpsError('invalid-argument', 'Summary must be between 5 and 160 characters');
    }

    if (description.length < 10 || description.length > 4000) {
        throw new functions.https.HttpsError('invalid-argument', 'Description must be between 10 and 4000 characters');
    }

    if (screenshotUrl && !/^https?:\/\/.+/i.test(screenshotUrl)) {
        throw new functions.https.HttpsError('invalid-argument', 'Screenshot URL must use http or https');
    }

    if (steps.length > 2000) {
        throw new functions.https.HttpsError('invalid-argument', 'Steps to reproduce are too long');
    }

    if (pageUrl.length > 500) {
        throw new functions.https.HttpsError('invalid-argument', 'Page URL is too long');
    }

    const reportRef = db.ref('bugReports').push();
    const report = {
        summary,
        description,
        steps: steps || null,
        pageUrl: pageUrl || null,
        userAgent: userAgent || null,
        screenSize: screenSize || null,
        reporterNickname: reporterNickname || 'Anonymous',
        reporterUid: reporterUid || null,
        severity,
        status: 'open',
        source,
        tournamentId,
        matchId,
        viewMode,
        strictCastlePick,
        screenshotUrl,
        pageHash,
        clientTimestamp,
        createdAt: new Date().toISOString()
    };

    await reportRef.set(report);

    try {
        const { sendTelegramStaffMessage, escapeHtml, getTelegramConfig } = require('./telegram');
        const siteUrl = getTelegramConfig().siteUrl;
        const adminLink = `${siteUrl}/#/report-bug`;
        const title = isPilotReport ? '🐛 <b>HotA pilot bug report</b>' : '🐛 <b>Bug report</b>';
        const lines = [
            title,
            `<b>${escapeHtml(summary)}</b>`,
            escapeHtml(description.slice(0, 600)),
            pageUrl ? `Page: ${escapeHtml(pageUrl)}` : null,
            tournamentId ? `Tournament: ${escapeHtml(tournamentId)}` : null,
            matchId ? `Match: ${escapeHtml(matchId)}` : null,
            viewMode ? `View: ${escapeHtml(viewMode)}` : null,
            strictCastlePick != null ? `strictCastlePick: ${strictCastlePick}` : null,
            screenshotUrl ? `Clip: ${escapeHtml(screenshotUrl)}` : null,
            `Reporter: ${escapeHtml(reporterNickname || 'Anonymous')}`,
            `Severity: ${escapeHtml(severity)}`,
            `ID: ${reportRef.key}`,
            adminLink ? `Form: ${escapeHtml(adminLink)}` : null
        ].filter(Boolean);

        await sendTelegramStaffMessage(lines.join('\n'), { parseMode: 'HTML' });
    } catch (notifyError) {
        console.error('reportBug telegram notification failed:', notifyError);
    }

    return { reportId: reportRef.key };
});

exports.notifyPilotBugReportCreated = functions.database.ref('/pilotBugReports/{reportId}').onCreate(async (snap, context) => {
    const report = snap.val();
    if (!report) {
        return null;
    }

    const reportId = context.params.reportId;
    const message = String(report.message || '').trim();

    try {
        const { sendTelegramStaffMessage, escapeHtml, getTelegramConfig } = require('./telegram');
        const siteUrl = getTelegramConfig().siteUrl;
        const adminLink = `${siteUrl}/#/admin/pilot-bug-reports`;
        const lines = [
            '🐛 <b>HotA pilot bug report</b>',
            escapeHtml(message.slice(0, 600)),
            report.route ? `Route: ${escapeHtml(String(report.route).slice(0, 200))}` : null,
            report.tournamentId ? `Tournament: ${escapeHtml(String(report.tournamentId))}` : null,
            report.matchId ? `Match: ${escapeHtml(String(report.matchId))}` : null,
            report.mode ? `Mode: ${escapeHtml(String(report.mode))}` : null,
            report.strictCastlePick != null ? `strictCastlePick: ${report.strictCastlePick}` : null,
            report.screenshotUrl ? `Clip: ${escapeHtml(String(report.screenshotUrl).slice(0, 200))}` : null,
            report.reporterUid ? `UID: ${escapeHtml(String(report.reporterUid).slice(0, 80))}` : null,
            `ID: ${escapeHtml(reportId)}`,
            adminLink ? `Admin: ${escapeHtml(adminLink)}` : null
        ].filter(Boolean);

        await sendTelegramStaffMessage(lines.join('\n'), { parseMode: 'HTML' });
    } catch (notifyError) {
        console.error('notifyPilotBugReportCreated failed:', notifyError);
    }

    return null;
});

const { createHomm3TournamentHandlerFactory } = require('./createHomm3TournamentCore');
exports.createHomm3Tournament = functions.https.onCall(createHomm3TournamentHandlerFactory(db, resolveDbUserId));

const { createSocialSharePageHandler } = require('./socialSharePageCore');
exports.socialSharePage = functions.https.onRequest(createSocialSharePageHandler(db));

// Telegram channel notifications (@vkgamingplay) — see telegramNotifications.js
Object.assign(exports, require('./telegramNotifications'));
// Cup announcements in Discord (#announcements + demo webhook) — see discordNotifications.js
Object.assign(exports, require('./discordNotifications'));
// Twitch chat cup posts (optional; disabled by default — use Discord instead)
Object.assign(exports, require('./twitchNotifications'));
const { createTwitchAnnounceOAuthHandler } = require('./twitchAnnounceOAuth');
// One-time OAuth for cup/game chat posts — register redirect URI in Twitch Developer Console:
// Production channel: https://us-central1-test-prod-app-81915.cloudfunctions.net/twitchAnnounceOAuth
// Demo cups (Telegram test_chat parity): .../twitchAnnounceOAuth?mode=demo
exports.twitchAnnounceOAuth = functions.https.onRequest(createTwitchAnnounceOAuthHandler());
Object.assign(exports, require('./telegramBot'));
Object.assign(exports, require('./telegramMatchCard'));
Object.assign(exports, require('./gazette'));

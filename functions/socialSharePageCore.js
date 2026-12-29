const DEFAULT_SITE = 'https://konoplay.com';
const DEFAULT_OG_IMAGE = 'https://konoplay.com/logo512.png';

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildHtml({ title, description, ogUrl, spaHashUrl, imageUrl }) {
    const safeTitle = escapeHtml(title);
    const safeDescription = escapeHtml(description);
    const safeOgUrl = escapeHtml(ogUrl);
    const safeImage = escapeHtml(imageUrl || DEFAULT_OG_IMAGE);
    const safeSpa = escapeHtml(spaHashUrl);

    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${safeTitle}</title>
<meta name="description" content="${safeDescription}"/>
<meta property="og:title" content="${safeTitle}"/>
<meta property="og:description" content="${safeDescription}"/>
<meta property="og:url" content="${safeOgUrl}"/>
<meta property="og:image" content="${safeImage}"/>
<meta property="og:type" content="website"/>
<meta name="twitter:card" content="summary"/>
<meta http-equiv="refresh" content="0;url=${safeSpa}"/>
<link rel="canonical" href="${safeSpa}"/>
</head>
<body>
<p><a href="${safeSpa}">${safeTitle}</a></p>
</body>
</html>`;
}

function parseSocialPath(reqPath) {
    const raw = String(reqPath || '').replace(/\/+$/, '');
    const match = raw.match(/^\/social(\/.*)?$/);
    if (!match) {
        return null;
    }
    const rest = match[1] || '/';
    return rest;
}

async function resolveTournamentMeta(db, tournamentId) {
    const snap = await db.ref(`tournaments/heroes3/${tournamentId}`).once('value');
    const tournament = snap.val();
    if (!tournament || tournament.isPublic === false) {
        return null;
    }
    const name = String(tournament.name || 'Tournament').trim();
    return {
        title: `${name} — Heroes 3 Bracket, Prize Pool & Stats | Konoplay`,
        description: `Bracket, roster, and prize pool for ${name} on Konoplay.`,
        spaPath: `/tournaments/homm3/${tournamentId}`
    };
}

async function findUserIdByNickname(db, nickname) {
    const normalized = String(nickname || '')
        .trim()
        .toLowerCase();
    if (!normalized) {
        return null;
    }
    const snap = await db.ref('users').once('value');
    const data = snap.val();
    if (!data || typeof data !== 'object') {
        return null;
    }
    for (const [uid, user] of Object.entries(data)) {
        const entered = String(user?.enteredNickname || '')
            .trim()
            .toLowerCase();
        if (entered && entered === normalized) {
            return uid;
        }
    }
    return null;
}

async function resolvePlayerMeta(db, playerKey) {
    const decoded = decodeURIComponent(String(playerKey || '').trim());
    if (!decoded) {
        return null;
    }

    let snap = await db.ref(`users/${decoded}`).once('value');
    let user = snap.val();
    if (!user) {
        const uid = await findUserIdByNickname(db, decoded);
        if (!uid) {
            return null;
        }
        snap = await db.ref(`users/${uid}`).once('value');
        user = snap.val();
    }
    if (!user) {
        return null;
    }

    const nickname = String(user.enteredNickname || user.name || 'Player').trim();
    const pathKey = encodeURIComponent(nickname || decoded);
    return {
        title: `${nickname} — HotA Rank, Cup Stats & Match History | Konoplay`,
        description: `HotA rank, cup results, and match history for ${nickname} on Konoplay.`,
        spaPath: `/players/${pathKey}`
    };
}

function createSocialSharePageHandler(db, options = {}) {
    const siteOrigin = String(options.siteOrigin || process.env.KONOPLAY_SITE_ORIGIN || DEFAULT_SITE).replace(
        /\/$/,
        ''
    );

    return async (req, res) => {
        try {
            const appPath = parseSocialPath(req.path);
            if (!appPath) {
                res.status(404).send('Not found');
                return;
            }

            let meta = null;
            const tournamentMatch = appPath.match(/^\/tournaments\/homm3\/([^/]+)$/);
            const playerMatch = appPath.match(/^\/players\/([^/]+)$/);

            if (tournamentMatch) {
                meta = await resolveTournamentMeta(db, decodeURIComponent(tournamentMatch[1]));
            } else if (playerMatch) {
                meta = await resolvePlayerMeta(db, decodeURIComponent(playerMatch[1]));
            } else if (appPath === '/' || appPath === '') {
                meta = {
                    title: 'Konoplay — Heroes III tournaments',
                    description:
                        'Open knockout cups, live brackets, and player stats. Prize pools on Matcherino.',
                    spaPath: '/'
                };
            }

            if (!meta) {
                res.status(404).send('Not found');
                return;
            }

            const ogUrl = `${siteOrigin}/social${meta.spaPath === '/' ? '/' : meta.spaPath}`;
            const spaHashUrl = `${siteOrigin}/#${meta.spaPath.startsWith('/') ? meta.spaPath : `/${meta.spaPath}`}`;

            res.set('Cache-Control', 'public, max-age=300');
            res.status(200).type('html').send(
                buildHtml({
                    title: meta.title,
                    description: meta.description,
                    ogUrl,
                    spaHashUrl,
                    imageUrl: DEFAULT_OG_IMAGE
                })
            );
        } catch (error) {
            console.error('socialSharePage error:', error);
            res.status(500).send('Error');
        }
    };
}

module.exports = {
    createSocialSharePageHandler
};
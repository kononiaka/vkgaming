/**
 * Optional build step: append public tournament and player URLs to build/sitemap.xml.
 * Uses the same RTDB URL as the client (REACT_APP_FIREBASE_DATABASE_URL).
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const SITE_ORIGIN = (process.env.REACT_APP_SITE_URL || 'https://konoplay.com').replace(/\/$/, '');
const DATABASE_URL = (
    process.env.REACT_APP_FIREBASE_DATABASE_URL || 'https://test-prod-app-81915-default-rtdb.firebaseio.com'
).replace(/\/$/, '');

const buildDir = path.join(__dirname, '..', 'build');
const sitemapPath = path.join(buildDir, 'sitemap.xml');
const publicFallback = path.join(__dirname, '..', 'public', 'sitemap.xml');

const fetchJson = (url) =>
    new Promise((resolve, reject) => {
        https
            .get(url, (res) => {
                let body = '';
                res.on('data', (chunk) => {
                    body += chunk;
                });
                res.on('end', () => {
                    if (res.statusCode && res.statusCode >= 400) {
                        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
                        return;
                    }
                    try {
                        resolve(JSON.parse(body));
                    } catch (error) {
                        reject(error);
                    }
                });
            })
            .on('error', reject);
    });

const xmlEscape = (value) =>
    String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

const urlEntry = (hashPath, changefreq, priority) => `    <url>
        <loc>${xmlEscape(`${SITE_ORIGIN}/#${hashPath}`)}</loc>
        <changefreq>${changefreq}</changefreq>
        <priority>${priority}</priority>
    </url>`;

async function main() {
    const baseXml = fs.existsSync(sitemapPath)
        ? fs.readFileSync(sitemapPath, 'utf8')
        : fs.readFileSync(publicFallback, 'utf8');

    const entries = [];

    try {
        const tournaments = await fetchJson(`${DATABASE_URL}/tournaments/heroes3.json`);
        if (tournaments && typeof tournaments === 'object') {
            Object.entries(tournaments).forEach(([id, cup]) => {
                if (!cup || cup.isPublic === false) {
                    return;
                }
                entries.push(urlEntry(`/tournaments/homm3/${encodeURIComponent(id)}`, 'weekly', '0.7'));
            });
        }
    } catch (error) {
        console.warn('generate-sitemap: could not load tournaments:', error.message);
    }

    try {
        const users = await fetchJson(`${DATABASE_URL}/users.json`);
        if (users && typeof users === 'object') {
            Object.entries(users).forEach(([uid, user]) => {
                if (!user?.enteredNickname) {
                    return;
                }
                entries.push(urlEntry(`/players/${encodeURIComponent(uid)}`, 'weekly', '0.65'));
            });
        }
    } catch (error) {
        console.warn('generate-sitemap: could not load players:', error.message);
    }

    if (entries.length === 0) {
        console.log('generate-sitemap: no dynamic URLs appended.');
        return;
    }

    const merged = baseXml.replace('</urlset>', `${entries.join('\n')}\n</urlset>`);
    fs.mkdirSync(buildDir, { recursive: true });
    fs.writeFileSync(sitemapPath, merged);
    console.log(`generate-sitemap: appended ${entries.length} dynamic URLs.`);
}

main().catch((error) => {
    console.warn('generate-sitemap: skipped:', error.message);
    process.exit(0);
});
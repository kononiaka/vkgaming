import { getSiteBaseUrl } from './appBasePath';

const DEFAULT_OG_IMAGE = 'https://konoplay.com/logo512.png';

/**
 * Crawler-friendly URL (Firebase hosting → socialSharePage function).
 * @param {string} appPath — SPA path e.g. `/tournaments/homm3/abc`
 */
export const buildSocialShareUrl = (appPath) => {
    const base = getSiteBaseUrl().replace(/\/$/, '');
    const normalized = String(appPath || '')
        .trim()
        .replace(/^#/, '')
        .replace(/^\//, '/');
    if (!normalized || normalized === '/') {
        return `${base}/social/`;
    }
    return `${base}/social${normalized.startsWith('/') ? normalized : `/${normalized}`}`;
};

export const DEFAULT_OG_IMAGE_URL = DEFAULT_OG_IMAGE;
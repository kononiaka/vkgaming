/**
 * Polar (polar.sh) hosted checkout links for host SaaS plans.
 * Supports CRA `REACT_APP_*` and `VITE_*` env aliases.
 */

function trimEnv(value) {
    if (value == null || String(value).trim() === '') {
        return '';
    }
    return String(value).trim();
}

/** Literal `process.env.REACT_APP_*` keys so CRA/webpack inlines them at build time. */
function reactOrVite(reactValue, viteValue) {
    return trimEnv(reactValue) || trimEnv(viteValue);
}

export const POLAR_CHECKOUT_LINKS = Object.freeze({
    standard_10: reactOrVite(
        process.env.REACT_APP_POLAR_CHECKOUT_STANDARD_10,
        process.env.VITE_POLAR_CHECKOUT_STANDARD_10
    ),
    all_access_20: reactOrVite(
        process.env.REACT_APP_POLAR_CHECKOUT_ALL_ACCESS_20,
        process.env.VITE_POLAR_CHECKOUT_ALL_ACCESS_20
    ),
    pro_49: reactOrVite(process.env.REACT_APP_POLAR_CHECKOUT_PRO_49, process.env.VITE_POLAR_CHECKOUT_PRO_49)
});

export const POLAR_PORTAL_URL = reactOrVite(
    process.env.REACT_APP_POLAR_PORTAL_URL,
    process.env.VITE_POLAR_PORTAL_URL
);

/**
 * @param {string} checkoutLink — Polar checkout link URL from the dashboard
 * @param {string} uid — Firebase auth uid (`customer_external_id` / metadata)
 * @returns {string|null}
 */
export function buildPolarCheckoutUrl(checkoutLink, uid) {
    const base = String(checkoutLink || '').trim();
    const userId = String(uid || '').trim();
    if (!base || !userId) {
        return null;
    }

    let url;
    try {
        url = new URL(base);
    } catch (_) {
        return null;
    }

    url.searchParams.set('customer_external_id', userId);
    url.searchParams.set('reference_id', userId);
    url.searchParams.set('metadata', JSON.stringify({ uid: userId }));

    return url.toString();
}

/**
 * @param {'standard_10' | 'all_access_20' | 'pro_49'} productKey
 * @param {string} uid
 */
export function buildPolarCheckoutUrlForProduct(productKey, uid) {
    return buildPolarCheckoutUrl(POLAR_CHECKOUT_LINKS[productKey], uid);
}

export function isPolarCheckoutConfigured() {
    return Boolean(
        POLAR_CHECKOUT_LINKS.standard_10 &&
            POLAR_CHECKOUT_LINKS.all_access_20 &&
            POLAR_CHECKOUT_LINKS.pro_49
    );
}

export function getPolarCustomerPortalUrl(fallbackFromSubscription) {
    const configured = POLAR_PORTAL_URL;
    if (configured) {
        return configured;
    }
    return fallbackFromSubscription || null;
}
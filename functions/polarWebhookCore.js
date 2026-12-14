const crypto = require('crypto');

const DEFAULT_TIMESTAMP_TOLERANCE_SEC = 300;

function resolveSigningKeys(secret) {
    const trimmed = String(secret || '').trim();
    if (!trimmed) {
        return [];
    }

    const keys = [];
    if (trimmed.startsWith('whsec_')) {
        keys.push(Buffer.from(trimmed.slice(6), 'base64'));
    }
    keys.push(Buffer.from(trimmed, 'utf8'));
    if (!trimmed.startsWith('whsec_')) {
        keys.push(Buffer.from(Buffer.from(trimmed, 'utf8').toString('base64'), 'utf8'));
    }

    const unique = [];
    for (const key of keys) {
        if (!unique.some((existing) => existing.equals(key))) {
            unique.push(key);
        }
    }
    return unique;
}

function parseWebhookSignatures(signatureHeader) {
    return String(signatureHeader || '')
        .split(' ')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const comma = part.indexOf(',');
            if (comma === -1) {
                return null;
            }
            const version = part.slice(0, comma);
            const signature = part.slice(comma + 1);
            return version === 'v1' && signature ? signature : null;
        })
        .filter(Boolean);
}

function verifyPolarWebhookSignature(rawBody, headers, secret, toleranceSec = DEFAULT_TIMESTAMP_TOLERANCE_SEC) {
    if (rawBody == null || !secret) {
        return false;
    }

    const webhookId = headers['webhook-id'];
    const webhookTimestamp = headers['webhook-timestamp'];
    const webhookSignature = headers['webhook-signature'];

    if (!webhookId || !webhookTimestamp || !webhookSignature) {
        return false;
    }

    const timestampSec = Number(webhookTimestamp);
    if (!Number.isFinite(timestampSec)) {
        return false;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - timestampSec) > toleranceSec) {
        return false;
    }

    const bodyString = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
    const signedContent = `${webhookId}.${webhookTimestamp}.${bodyString}`;
    const providedSignatures = parseWebhookSignatures(webhookSignature);

    if (providedSignatures.length === 0) {
        return false;
    }

    for (const key of resolveSigningKeys(secret)) {
        const expected = crypto.createHmac('sha256', key).update(signedContent).digest('base64');
        const expectedBuf = Buffer.from(expected, 'utf8');

        for (const provided of providedSignatures) {
            const providedBuf = Buffer.from(provided, 'utf8');
            if (expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
                return true;
            }
        }
    }

    return false;
}

function buildPolarConfig(firebasePolar = {}) {
    const polar = firebasePolar && typeof firebasePolar === 'object' ? firebasePolar : {};
    return {
        webhookSecret: polar.webhook_secret || process.env.POLAR_WEBHOOK_SECRET || '',
        productStandard10: String(
            polar.product_standard_10 || process.env.POLAR_PRODUCT_STANDARD_10 || ''
        ).trim(),
        productAllAccess20: String(
            polar.product_all_access_20 || process.env.POLAR_PRODUCT_ALL_ACCESS_20 || ''
        ).trim(),
        productPro49: String(polar.product_pro_49 || process.env.POLAR_PRODUCT_PRO_49 || '').trim(),
        customerPortalUrl: String(polar.customer_portal_url || process.env.POLAR_CUSTOMER_PORTAL_URL || '').trim()
    };
}

function pickUidFromData(data) {
    if (!data || typeof data !== 'object') {
        return '';
    }

    const customer = data.customer && typeof data.customer === 'object' ? data.customer : null;
    const candidates = [
        customer?.external_id,
        data.external_customer_id,
        data.customer_external_id,
        data.metadata?.uid,
        typeof data.metadata === 'object' ? data.metadata.uid : null,
        data.custom_field_data?.uid
    ];

    for (const value of candidates) {
        if (value != null && String(value).trim() !== '') {
            return String(value).trim();
        }
    }

    return '';
}

function parseProductId(data) {
    if (!data || typeof data !== 'object') {
        return '';
    }
    const candidates = [data.product_id, data.product?.id];
    for (const value of candidates) {
        if (value != null && String(value).trim() !== '') {
            return String(value).trim();
        }
    }
    return '';
}

function parsePeriodEndMs(data) {
    const candidates = [data?.current_period_end, data?.ends_at, data?.ended_at];
    for (const value of candidates) {
        if (!value) {
            continue;
        }
        const ms = Date.parse(value);
        if (Number.isFinite(ms)) {
            return ms;
        }
    }
    return null;
}

function passFieldForProduct(productId, config) {
    if (!productId) {
        return null;
    }
    if (config.productStandard10 && productId === config.productStandard10) {
        return 'standard_10';
    }
    if (config.productAllAccess20 && productId === config.productAllAccess20) {
        return 'all_access_20';
    }
    return null;
}

function isProProduct(productId, config) {
    return Boolean(config.productPro49 && productId && productId === config.productPro49);
}

function mapPolarSubscriptionStatus(polarStatus, eventType) {
    const status = String(polarStatus || '').toLowerCase();

    if (eventType === 'subscription.revoked') {
        return 'expired';
    }

    if (eventType === 'subscription.canceled') {
        return 'cancelled';
    }

    if (status === 'active' || status === 'trialing') {
        return 'active';
    }
    if (status === 'past_due') {
        return 'past_due';
    }
    if (status === 'canceled' || status === 'cancelled') {
        return 'cancelled';
    }
    if (status === 'revoked' || status === 'ended' || status === 'expired' || status === 'incomplete_expired') {
        return 'expired';
    }

    if (
        eventType === 'subscription.created' ||
        eventType === 'subscription.active' ||
        eventType === 'subscription.updated' ||
        eventType === 'subscription.uncanceled'
    ) {
        return 'active';
    }

    return status || 'active';
}

async function claimLedgerEvent(db, uid, eventId, eventName) {
    const ledgerRef = db.ref(`users/${uid}/entitlements/ledger/${eventId}`);
    const claimResult = await ledgerRef.transaction((current) => {
        if (current != null) {
            return undefined;
        }
        return {
            eventName,
            status: 'processing',
            startedAt: Date.now()
        };
    });

    if (!claimResult.committed || !claimResult.snapshot.val()) {
        return { duplicate: true, ledgerRef };
    }

    return { duplicate: false, ledgerRef };
}

async function commitLedger(ledgerRef, entry) {
    await ledgerRef.update({
        ...entry,
        status: 'processed',
        processedAt: Date.now()
    });
}

async function incrementPass(db, uid, passField) {
    const passRef = db.ref(`users/${uid}/entitlements/passes/${passField}`);
    await passRef.transaction((current) => Math.max(0, Number(current) || 0) + 1);

    const passesRef = db.ref(`users/${uid}/entitlements/passes`);
    await passesRef.transaction((current) => {
        const base = current && typeof current === 'object' ? current : {};
        return {
            standard_10: Math.max(0, Number(base.standard_10) || 0),
            all_access_20: Math.max(0, Number(base.all_access_20) || 0)
        };
    });
}

async function applySubscriptionUpdate(db, uid, data, config, eventType) {
    const productId = parseProductId(data);
    if (productId && !isProProduct(productId, config)) {
        console.warn(`Polar subscription product ${productId} does not match configured Pro product`);
    }

    const status = mapPolarSubscriptionStatus(data?.status, eventType);
    const currentPeriodEnd = parsePeriodEndMs(data);
    const providerSubscriptionId = data?.id ? String(data.id) : null;
    const updatePaymentUrl = config.customerPortalUrl || null;

    const subscriptionPatch = {
        tier: 'pro_49',
        status,
        providerSubscriptionId,
        updatePaymentUrl
    };

    if (currentPeriodEnd != null) {
        subscriptionPatch.currentPeriodEnd = currentPeriodEnd;
    }

    if (eventType === 'subscription.revoked') {
        subscriptionPatch.status = 'expired';
        if (currentPeriodEnd == null) {
            subscriptionPatch.currentPeriodEnd = Date.now();
        }
    }

    const subRef = db.ref(`users/${uid}/entitlements/subscription`);
    await subRef.transaction((current) => ({
        ...(current || {}),
        ...subscriptionPatch
    }));
}

async function processPolarWebhookEvent(db, payload, eventType, webhookId, config = buildPolarConfig()) {
    const data = payload?.data;
    const uid = pickUidFromData(data);

    if (!uid) {
        throw new Error('Missing customer external id / uid metadata');
    }

    const eventId = webhookId || payload?.id || (data?.id ? `${eventType}:${data.id}` : '');
    if (!eventId) {
        throw new Error('Missing webhook event id');
    }

    const { duplicate, ledgerRef } = await claimLedgerEvent(db, uid, eventId, eventType);
    if (duplicate) {
        return { ignored: true, reason: 'duplicate' };
    }

    if (eventType === 'order.paid') {
        const productId = parseProductId(data);

        if (isProProduct(productId, config)) {
            await commitLedger(ledgerRef, { eventType, status: 'skipped_pro_product', productId });
            return { ignored: true, reason: 'pro_product_order' };
        }

        if (data?.subscription_id && productId && isProProduct(productId, config)) {
            await commitLedger(ledgerRef, { eventType, status: 'skipped_subscription_order', productId });
            return { ignored: true, reason: 'subscription_renewal' };
        }

        const passField = passFieldForProduct(productId, config);
        if (!passField) {
            await commitLedger(ledgerRef, { eventType, status: 'skipped_unknown_product', productId });
            return { ignored: true, reason: 'unknown_product' };
        }

        await incrementPass(db, uid, passField);
        await commitLedger(ledgerRef, { eventType, passField, productId });
        return { ok: true, type: 'order', passField };
    }

    if (
        eventType === 'subscription.created' ||
        eventType === 'subscription.active' ||
        eventType === 'subscription.updated' ||
        eventType === 'subscription.uncanceled' ||
        eventType === 'subscription.canceled' ||
        eventType === 'subscription.revoked'
    ) {
        const productId = parseProductId(data);
        if (productId && !isProProduct(productId, config)) {
            await commitLedger(ledgerRef, { eventType, status: 'skipped_non_pro_product', productId });
            return { ignored: true, reason: 'non_pro_subscription' };
        }

        await applySubscriptionUpdate(db, uid, data, config, eventType);
        await commitLedger(ledgerRef, {
            eventType,
            providerSubscriptionId: data?.id ? String(data.id) : null,
            polarStatus: data?.status || null
        });
        return { ok: true, type: 'subscription', eventType };
    }

    await commitLedger(ledgerRef, { eventType, status: 'ignored_unhandled' });
    return { ignored: true, reason: 'unhandled_event' };
}

module.exports = {
    verifyPolarWebhookSignature,
    processPolarWebhookEvent,
    pickUidFromData,
    parseProductId,
    passFieldForProduct,
    mapPolarSubscriptionStatus,
    buildPolarConfig,
    resolveSigningKeys,
    DEFAULT_TIMESTAMP_TOLERANCE_SEC
};
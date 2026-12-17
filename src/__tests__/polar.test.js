const crypto = require('crypto');

const {
    verifyPolarWebhookSignature,
    processPolarWebhookEvent,
    pickUidFromData,
    mapPolarSubscriptionStatus,
    DEFAULT_TIMESTAMP_TOLERANCE_SEC
} = require('../../functions/polarWebhookCore');

function createMemoryDb() {
    const nodes = {};

    const ref = (path) => ({
        transaction(updateFn) {
            const current = Object.prototype.hasOwnProperty.call(nodes, path) ? nodes[path] : null;
            const next = updateFn(current);
            if (next === undefined) {
                return Promise.resolve({
                    committed: false,
                    snapshot: { val: () => current }
                });
            }
            nodes[path] = next;
            return Promise.resolve({
                committed: true,
                snapshot: { val: () => next }
            });
        },
        update(patch) {
            nodes[path] = { ...(nodes[path] || {}), ...patch };
            return Promise.resolve();
        }
    });

    return { nodes, ref: (path) => ref(path) };
}

function signPolarWebhook(body, secret, { webhookId = 'msg_test', timestamp } = {}) {
    const ts = String(timestamp ?? Math.floor(Date.now() / 1000));
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    const signedContent = `${webhookId}.${ts}.${payload}`;
    const key = secret.startsWith('whsec_') ? Buffer.from(secret.slice(6), 'base64') : Buffer.from(secret, 'utf8');
    const signature = crypto.createHmac('sha256', key).update(signedContent).digest('base64');
    return {
        webhookId,
        timestamp: ts,
        signature: `v1,${signature}`,
        rawBody: payload
    };
}

describe('polar checkout urls', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        process.env = { ...originalEnv };
        process.env.REACT_APP_POLAR_CHECKOUT_STANDARD_10 = 'https://buy.polar.sh/polar_cl_standard';
        process.env.REACT_APP_POLAR_CHECKOUT_ALL_ACCESS_20 = 'https://buy.polar.sh/polar_cl_allaccess';
        process.env.REACT_APP_POLAR_CHECKOUT_PRO_49 = 'https://buy.polar.sh/polar_cl_pro';
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    test('buildPolarCheckoutUrl attaches customer_external_id and metadata uid', () => {
        jest.isolateModules(() => {
            const { buildPolarCheckoutUrlForProduct } = require('../config/polar');
            const url = new URL(buildPolarCheckoutUrlForProduct('standard_10', 'firebase-uid-abc'));
            expect(url.searchParams.get('customer_external_id')).toBe('firebase-uid-abc');
            expect(JSON.parse(url.searchParams.get('metadata'))).toEqual({ uid: 'firebase-uid-abc' });
        });
    });

    test('returns null without uid or checkout link', () => {
        jest.isolateModules(() => {
            const { buildPolarCheckoutUrl } = require('../config/polar');
            expect(buildPolarCheckoutUrl('https://buy.polar.sh/x', '')).toBeNull();
            expect(buildPolarCheckoutUrl('', 'uid')).toBeNull();
        });
    });
});

describe('verifyPolarWebhookSignature', () => {
    const secret = `whsec_${Buffer.from('polar-test-signing-secret').toString('base64')}`;

    test('accepts a valid Standard Webhooks signature', () => {
        const body = JSON.stringify({ type: 'order.paid', data: { id: 'ord_1' } });
        const signed = signPolarWebhook(body, secret);
        expect(
            verifyPolarWebhookSignature(
                signed.rawBody,
                {
                    'webhook-id': signed.webhookId,
                    'webhook-timestamp': signed.timestamp,
                    'webhook-signature': signed.signature
                },
                secret
            )
        ).toBe(true);
    });

    test('rejects tampered body', () => {
        const body = JSON.stringify({ type: 'order.paid', data: { id: 'ord_1' } });
        const signed = signPolarWebhook(body, secret);
        expect(
            verifyPolarWebhookSignature(
                `${signed.rawBody}x`,
                {
                    'webhook-id': signed.webhookId,
                    'webhook-timestamp': signed.timestamp,
                    'webhook-signature': signed.signature
                },
                secret
            )
        ).toBe(false);
    });

    test('rejects stale timestamps', () => {
        const body = JSON.stringify({ type: 'order.paid', data: { id: 'ord_1' } });
        const staleTs = Math.floor(Date.now() / 1000) - DEFAULT_TIMESTAMP_TOLERANCE_SEC - 60;
        const signed = signPolarWebhook(body, secret, { timestamp: staleTs });
        expect(
            verifyPolarWebhookSignature(
                signed.rawBody,
                {
                    'webhook-id': signed.webhookId,
                    'webhook-timestamp': signed.timestamp,
                    'webhook-signature': signed.signature
                },
                secret
            )
        ).toBe(false);
    });
});

describe('pickUidFromData', () => {
    test('prefers customer.external_id with metadata fallback', () => {
        expect(
            pickUidFromData({
                customer: { external_id: 'uid-primary' },
                metadata: { uid: 'uid-meta' }
            })
        ).toBe('uid-primary');
        expect(pickUidFromData({ metadata: { uid: 'uid-meta' } })).toBe('uid-meta');
        expect(pickUidFromData({ custom_field_data: { uid: 'uid-custom' } })).toBe('uid-custom');
    });
});

describe('processPolarWebhookEvent', () => {
    const originalEnv = process.env;
    let db;

    beforeEach(() => {
        process.env = {
            ...originalEnv,
            POLAR_PRODUCT_STANDARD_10: 'prod_standard',
            POLAR_PRODUCT_ALL_ACCESS_20: 'prod_allaccess',
            POLAR_PRODUCT_PRO_49: 'prod_pro',
            POLAR_CUSTOMER_PORTAL_URL: 'https://polar.sh/portal/test'
        };
        db = createMemoryDb();
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    test('order.paid increments standard pass once and deduplicates webhook-id', async () => {
        const payload = {
            type: 'order.paid',
            data: {
                id: 'ord_1',
                product_id: 'prod_standard',
                customer: { external_id: 'user-abc' }
            }
        };

        const first = await processPolarWebhookEvent(db, payload, 'order.paid', 'msg_dup_1');
        const second = await processPolarWebhookEvent(db, payload, 'order.paid', 'msg_dup_1');

        expect(first).toEqual({ ok: true, type: 'order', passField: 'standard_10' });
        expect(second).toEqual({ ignored: true, reason: 'duplicate' });
        expect(db.nodes['users/user-abc/entitlements/passes/standard_10']).toBe(1);
    });

    test('order.paid ignores Pro subscription product orders', async () => {
        const payload = {
            type: 'order.paid',
            data: {
                id: 'ord_pro',
                product_id: 'prod_pro',
                subscription_id: 'sub_1',
                customer: { external_id: 'user-pro' }
            }
        };

        const result = await processPolarWebhookEvent(db, payload, 'order.paid', 'msg_pro_order');
        expect(result).toEqual({ ignored: true, reason: 'pro_product_order' });
        expect(db.nodes['users/user-pro/entitlements/passes/standard_10']).toBeUndefined();
    });

    test('subscription.active writes pro subscription fields', async () => {
        const periodEnd = '2030-06-01T00:00:00.000Z';
        const payload = {
            type: 'subscription.active',
            data: {
                id: 'sub_active',
                status: 'active',
                product_id: 'prod_pro',
                current_period_end: periodEnd,
                customer: { external_id: 'user-sub' }
            }
        };

        const result = await processPolarWebhookEvent(db, payload, 'subscription.active', 'msg_sub_active');
        expect(result.ok).toBe(true);

        const sub = db.nodes['users/user-sub/entitlements/subscription'];
        expect(sub.tier).toBe('pro_49');
        expect(sub.status).toBe('active');
        expect(sub.providerSubscriptionId).toBe('sub_active');
        expect(sub.currentPeriodEnd).toBe(Date.parse(periodEnd));
        expect(sub.updatePaymentUrl).toBe('https://polar.sh/portal/test');
    });

    test('subscription.canceled preserves period end; subscription.revoked expires', async () => {
        const periodEnd = '2030-06-01T00:00:00.000Z';

        await processPolarWebhookEvent(
            db,
            {
                type: 'subscription.canceled',
                data: {
                    id: 'sub_cancel',
                    status: 'canceled',
                    cancel_at_period_end: true,
                    product_id: 'prod_pro',
                    current_period_end: periodEnd,
                    customer: { external_id: 'user-cancel' }
                }
            },
            'subscription.canceled',
            'msg_sub_cancel'
        );

        const cancelled = db.nodes['users/user-cancel/entitlements/subscription'];
        expect(cancelled.status).toBe('cancelled');
        expect(cancelled.currentPeriodEnd).toBe(Date.parse(periodEnd));

        await processPolarWebhookEvent(
            db,
            {
                type: 'subscription.revoked',
                data: {
                    id: 'sub_revoked',
                    status: 'revoked',
                    product_id: 'prod_pro',
                    customer: { external_id: 'user-revoked' }
                }
            },
            'subscription.revoked',
            'msg_sub_revoked'
        );

        const revoked = db.nodes['users/user-revoked/entitlements/subscription'];
        expect(revoked.status).toBe('expired');
    });
});

describe('mapPolarSubscriptionStatus', () => {
    test('maps lifecycle events', () => {
        expect(mapPolarSubscriptionStatus('active', 'subscription.active')).toBe('active');
        expect(mapPolarSubscriptionStatus('canceled', 'subscription.canceled')).toBe('cancelled');
        expect(mapPolarSubscriptionStatus('revoked', 'subscription.revoked')).toBe('expired');
    });
});

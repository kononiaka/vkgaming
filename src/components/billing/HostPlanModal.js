import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Modal from '../Modal/Modal';
import AuthContext from '../../store/auth-context';
import { fetchUserEntitlements } from '../../api/hostEntitlements';
import {
    getPassBalances,
    hasActiveProSubscription,
    HOST_PLAN_TIER_IDS
} from '../../config/hostPlans';
import {
    buildPolarCheckoutUrlForProduct,
    getPolarCustomerPortalUrl,
    isPolarCheckoutConfigured
} from '../../config/polar';
import { getFirebaseUid } from '../../api/authFetch';

import classes from './HostPlanModal.module.css';

const formatPeriodEnd = (ms) => {
    const value = Number(ms);
    if (!Number.isFinite(value) || value <= 0) {
        return null;
    }
    return new Date(value).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
};

const HostPlanModal = ({ onClose, highlightTier = null }) => {
    const authCtx = useContext(AuthContext);
    const uid = getFirebaseUid();
    const [entitlements, setEntitlements] = useState(null);
    const [loading, setLoading] = useState(true);

    const loadEntitlements = useCallback(async () => {
        if (!uid) {
            setEntitlements(null);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const data = await fetchUserEntitlements(uid);
            setEntitlements(data);
        } catch (error) {
            console.error('Failed to load host entitlements:', error);
            setEntitlements(null);
        } finally {
            setLoading(false);
        }
    }, [uid]);

    useEffect(() => {
        loadEntitlements();
    }, [loadEntitlements]);

    const passBalances = useMemo(() => getPassBalances(entitlements), [entitlements]);
    const hasPro = useMemo(() => hasActiveProSubscription(entitlements), [entitlements]);
    const subscription = entitlements?.subscription;
    const periodEndLabel = formatPeriodEnd(subscription?.currentPeriodEnd);
    const checkoutReady = isPolarCheckoutConfigured();
    const portalUrl = getPolarCustomerPortalUrl(subscription?.updatePaymentUrl);

    const openCheckout = (productKey) => {
        if (!uid) {
            authCtx.setNotificationShown(true, 'Log in to purchase host plans.', 'warning', 5);
            return;
        }
        const url = buildPolarCheckoutUrlForProduct(productKey, uid);
        if (!url) {
            authCtx.setNotificationShown(
                true,
                'Checkout is not configured yet. Contact the site organizer.',
                'warning',
                6
            );
            return;
        }
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    const tierCardClass = (tierId) => {
        const highlighted = highlightTier && highlightTier === tierId;
        return `${classes.tierCard} ${highlighted ? classes.tierCardHighlight : ''}`.trim();
    };

    return (
        <Modal onClose={onClose} centerContent>
            <div className={classes.shell} onClick={(event) => event.stopPropagation()}>
                <header className={classes.header}>
                    <h2 className={classes.title}>Host plans &amp; passes</h2>
                    <p className={classes.subtitle}>
                        Tournament management software for organizers — bracket tools, formats, and host controls. Not
                        gambling, entry fees, or prize pools.
                    </p>
                </header>

                <div className={classes.body}>
                    {loading ? (
                        <p className={classes.muted}>Loading your organizer entitlements…</p>
                    ) : (
                        <div className={classes.balanceRow}>
                            <span>
                                <strong>Standard passes:</strong> {passBalances.standard_10}
                            </span>
                            <span>
                                <strong>All-Access passes:</strong> {passBalances.all_access_20}
                            </span>
                            <span>
                                <strong>Pro subscription:</strong>{' '}
                                {hasPro ? (
                                    <>
                                        Active
                                        {periodEndLabel ? ` — renews / ends ${periodEndLabel}` : ''}
                                    </>
                                ) : subscription?.status ? (
                                    `Inactive (${subscription.status})`
                                ) : (
                                    'Not subscribed'
                                )}
                            </span>
                        </div>
                    )}

                    {!checkoutReady ? (
                        <p className={classes.configNote}>
                            Polar checkout links are not configured in this environment.
                        </p>
                    ) : null}

                    <div className={classes.tierGrid}>
                        <article className={tierCardClass(HOST_PLAN_TIER_IDS.FREE)}>
                            <h3 className={classes.tierName}>Free</h3>
                            <p className={classes.tierPrice}>$0</p>
                            <p className={classes.tierLead}>Up to 4 players (kick-off)</p>
                            <ul className={classes.tierList}>
                                <li>Single elimination kick-off</li>
                                <li>Core bracket &amp; registration tools</li>
                            </ul>
                            <p className={classes.tierFoot}>Included with your Konoplay account.</p>
                        </article>

                        <article className={tierCardClass(HOST_PLAN_TIER_IDS.STANDARD_10)}>
                            <h3 className={classes.tierName}>Standard tournament pass</h3>
                            <p className={classes.tierPrice}>$10</p>
                            <ul className={classes.tierList}>
                                <li>One tournament</li>
                                <li>Up to 32 players</li>
                                <li>Single elim, Swiss, League</li>
                            </ul>
                            <button
                                type="button"
                                className={classes.buyBtn}
                                onClick={() => openCheckout('standard_10')}
                                disabled={!uid || !checkoutReady}
                            >
                                Buy Standard pass
                            </button>
                        </article>

                        <article className={tierCardClass(HOST_PLAN_TIER_IDS.ALL_ACCESS_20)}>
                            <h3 className={classes.tierName}>All-Access tournament pass</h3>
                            <p className={classes.tierPrice}>$20</p>
                            <ul className={classes.tierList}>
                                <li>One tournament</li>
                                <li>Unlimited players &amp; formats</li>
                                <li>Matcherino waitlist &amp; advanced host settings</li>
                            </ul>
                            <button
                                type="button"
                                className={classes.buyBtn}
                                onClick={() => openCheckout('all_access_20')}
                                disabled={!uid || !checkoutReady}
                            >
                                Buy All-Access pass
                            </button>
                        </article>

                        <article className={tierCardClass(HOST_PLAN_TIER_IDS.PRO_49)}>
                            <h3 className={classes.tierName}>Pro organizer subscription</h3>
                            <p className={classes.tierPrice}>$49 / mo</p>
                            <ul className={classes.tierList}>
                                <li>Unlimited tournaments while active</li>
                                <li>All formats &amp; pro host tools</li>
                                <li>Organizer subscription billing via Polar</li>
                            </ul>
                            {portalUrl && (
                                <p className={classes.manageLink}>
                                    <a href={portalUrl} target="_blank" rel="noreferrer">
                                        Manage billing / update payment
                                    </a>
                                </p>
                            )}
                            <button
                                type="button"
                                className={classes.buyBtn}
                                onClick={() => openCheckout('pro_49')}
                                disabled={!uid || !checkoutReady}
                            >
                                {hasPro ? 'Change Pro plan' : 'Subscribe to Pro'}
                            </button>
                        </article>
                    </div>
                </div>

                <footer className={classes.footer}>
                    <button type="button" className={classes.closeBtn} onClick={onClose}>
                        Close
                    </button>
                </footer>
            </div>
        </Modal>
    );
};

export default HostPlanModal;
import { useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthContext from '../../store/auth-context';

import DonationLeaderboard from '../DonationLeaderboard/DonationLeaderboard';
import classes from './Support.module.css';

const BMC_URL = process.env.REACT_APP_BMC_URL || 'https://buymeacoffee.com/konoplay';
const DONATION_ALERTS_URL = 'https://www.donationalerts.com/r/konoplay';
const MONOBANK_URL = 'https://send.monobank.ua/jar/834ApdUfdC';

const Support = () => {
    const authCtx = useContext(AuthContext);
    const [loginPrompt, setLoginPrompt] = useState(false);

    const ensureLoggedIn = (event) => {
        if (!authCtx.isLogged) {
            event?.preventDefault();
            setLoginPrompt(true);
            return false;
        }
        return true;
    };

    return (
        <div className={`${classes.page} data-page`}>
            <div className={classes.layout}>
                <div className={classes.mainColumn}>
                    <header className={classes.pageHeader}>
                        <div>
                            <h1 className={classes.pageTitle}>Support</h1>
                            <p className={classes.pageSubtitle}>
                                Voluntary creator tips only — konoplay does not process payments or hold prize funds.
                            </p>
                        </div>
                    </header>

                    <section className={classes.infoPanel}>
                        <p className={classes.infoLead}>
                            Buy Me a Coffee and Donation Alerts are optional ways to thank the people behind konoplay.
                            Payments happen entirely on those external sites — we never see your card or wallet details
                            here.
                        </p>
                        <p className={classes.infoDetail}>
                            <strong>Tournament prize pools</strong> are separate: use each cup&apos;s Matcherino
                            &quot;Contribute to Prize Pool&quot; link (hosted on matcherino.com). Tips below only affect
                            your personal supporter stats on konoplay, not cup payouts. See{' '}
                            <Link to="/terms">Terms</Link> and <Link to="/privacy">Privacy</Link>.
                        </p>
                        {authCtx.isLogged && authCtx.userNickName && (
                            <p className={classes.accountLine}>
                                Your account: <strong>{authCtx.userNickName}</strong>
                            </p>
                        )}
                        {!authCtx.isLogged && (
                            <p className={classes.loginHint}>
                                <Link to="/auth">Log in</Link> first if you want tips linked to your supporter stats.
                            </p>
                        )}
                    </section>

                    {loginPrompt && (
                        <div className={classes.loginBanner} role="alert">
                            <span>
                                Please <Link to="/auth">log in</Link> first to link tips to your account.
                            </span>
                            <button
                                type="button"
                                className={classes.loginBannerClose}
                                onClick={() => setLoginPrompt(false)}
                                aria-label="Dismiss"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    <section className={classes.section} id="donation-alerts">
                        <h2 className={classes.sectionTitle}>Donation Alerts</h2>
                        <p className={classes.sectionNote}>
                            Personal creator tips — use your supporter name from <Link to="/profile">Profile</Link> as
                            the donor name so we can thank you on the leaderboard.
                        </p>
                        <div className={classes.actionRow}>
                            <a
                                href={DONATION_ALERTS_URL}
                                target="_blank"
                                rel="noreferrer"
                                className={classes.primaryBtn}
                                onClick={ensureLoggedIn}
                            >
                                Open Donation Alerts
                            </a>
                        </div>
                    </section>

                    <section className={classes.section} id="buy-me-a-coffee">
                        <h2 className={classes.sectionTitle}>Buy Me a Coffee</h2>
                        <p className={classes.sectionNote}>
                            International creator tips — use the same supporter name from{' '}
                            <Link to="/profile">Profile</Link> as the supporter name.
                        </p>
                        <div className={classes.actionRow}>
                            <a
                                href={BMC_URL}
                                target="_blank"
                                rel="noreferrer"
                                className={classes.primaryBtn}
                                onClick={ensureLoggedIn}
                            >
                                Open Buy Me a Coffee
                            </a>
                        </div>
                    </section>

                    <section className={classes.section}>
                        <h2 className={classes.sectionTitle}>Other</h2>
                        <p className={classes.sectionNote}>Direct transfer via MonoBank (personal support).</p>
                        <div className={classes.actionRow}>
                            <a
                                href={MONOBANK_URL}
                                target="_blank"
                                rel="noreferrer"
                                className={classes.secondaryBtn}
                            >
                                Donate via MonoBank
                            </a>
                        </div>
                    </section>

                    <p className={classes.studioCredit}>
                        Website bug? <Link to="/report-bug">Report it here</Link>. Ideas or feedback? Email{' '}
                        <a href="mailto:kononiaka.vladimir@gmail.com">kononiaka.vladimir@gmail.com</a> or visit{' '}
                        <a href="https://www.facebook.com/groups/grafwebstudio" target="_blank" rel="noreferrer">
                            Graf Studio
                        </a>
                        .
                    </p>
                </div>

                <aside className={classes.sidebarColumn} aria-label="Top supporters">
                    <div className={classes.sidebarPanel}>
                        <DonationLeaderboard variant="panel" limit={10} showFooter />
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default Support;
import { Link } from 'react-router-dom';

import classes from './Legal.module.css';

const ORGANIZER_EMAIL = 'kononiaka.vladimir@gmail.com';

const Privacy = () => (
    <div className={`${classes.wrapper} data-page`}>
        <header className={classes.pageHeader}>
            <h1 className={classes.pageTitle}>Privacy Policy</h1>
            <p className={classes.pageSubtitle}>
                How konoplay.com handles personal data (GDPR-oriented summary, December 2026).
            </p>
        </header>

        <section className={classes.section}>
            <h2>Data controller</h2>
            <p>
                Tournament and account data for konoplay.com is managed by the site organizers. Contact:{' '}
                <a href={`mailto:${ORGANIZER_EMAIL}`}>{ORGANIZER_EMAIL}</a>.
            </p>
        </section>

        <section className={classes.section}>
            <h2>What we store on konoplay</h2>
            <ul>
                <li>Account identifiers (e.g. Twitch / YouTube login, internal user id) and display nickname.</li>
                <li>Tournament participation, ratings, match results, and optional profile links you provide.</li>
                <li>
                    Country code for flag display (derived from connection region when you sign in — we do not show or
                    store raw IP addresses on public profiles).
                </li>
                <li>
                    Optional supporter stats when you tip via external services using a matching supporter name (see
                    Support page — not prize-pool funding).
                </li>
                <li>Cup settings you or hosts save, including optional Matcherino bounty URLs.</li>
            </ul>
        </section>

        <section className={classes.section}>
            <h2>What we do not do on-site</h2>
            <p>
                Konoplay does not collect card numbers, billing addresses, or bank details. Payment and prize-pool
                transactions happen on third-party sites (Matcherino, Buy Me a Coffee, Donation Alerts, etc.) under
                their own privacy policies.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Third-party services</h2>
            <p>
                The site uses Firebase (hosting / database / authentication), OAuth providers for login, and public APIs
                (e.g. Matcherino bounty data for display). Those providers process data according to their terms.
                External tip links open in a new tab; konoplay does not receive your full payment details from them.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Your rights</h2>
            <p>
                You may request access, correction, or deletion of your account data by emailing the organizer or via{' '}
                <Link to="/help">Help</Link> channels. You may stop using the site at any time.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Cookies &amp; local storage</h2>
            <p>
                We use browser storage needed for login sessions and preferences. The public HTML shell does not load
                third-party advertising or tracking scripts.
            </p>
        </section>

        <p className={classes.contact}>
            <Link to="/terms">Terms</Link> · <Link to="/rules">Cup rules</Link> ·{' '}
            <a href={`mailto:${ORGANIZER_EMAIL}`}>{ORGANIZER_EMAIL}</a>
        </p>
    </div>
);

export default Privacy;

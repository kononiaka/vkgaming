import { Link } from 'react-router-dom';

import classes from './Legal.module.css';

const ORGANIZER_EMAIL = 'kononiaka.vladimir@gmail.com';

const Terms = () => (
    <div className={`${classes.wrapper} data-page`}>
        <header className={classes.pageHeader}>
            <h1 className={classes.pageTitle}>Terms of Service</h1>
            <p className={classes.pageSubtitle}>
                Tournament rules and platform terms for konoplay.com (last updated December 2026).
            </p>
        </header>

        <section className={classes.section}>
            <h2>What konoplay is</h2>
            <p>
                Konoplay is a community tournament site for Heroes III cups: brackets, registration, stats, and public
                prize-pool display. Konoplay is operated as a fan / organizer project, not a gambling or payment
                service.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Payments &amp; prize pools</h2>
            <p>
                <strong>Konoplay does not process card payments, e-wallets, or bank transfers on this website.</strong>{' '}
                Konoplay does not hold, escrow, or pay out tournament prize money.
            </p>
            <ul>
                <li>
                    <strong>Tournament prize pools</strong> are funded and paid out through third-party platforms such
                    as{' '}
                    <a href="https://matcherino.com" target="_blank" rel="noopener noreferrer">
                        Matcherino
                    </a>{' '}
                    when a host links a bounty URL to a cup. Contributors leave konoplay.com to pay on Matcherino.
                </li>
                <li>
                    <strong>Voluntary creator tips</strong> (Buy Me a Coffee, Donation Alerts, MonoBank, etc.) support
                    the site and creator personally. They are separate from any cup prize pool and are handled entirely
                    on those external services.
                </li>
            </ul>
            <p>
                Displayed prize-pool totals and supporter names may be loaded from Matcherino&apos;s public API or
                historical cup data for convenience; always confirm amounts on the official Matcherino page before
                contributing.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Tournament participation</h2>
            <p>
                By registering for a cup you agree to fair play, accurate result reporting, and the specific format
                announced by the host. Cup conduct rules are summarized on the <Link to="/rules">Rules</Link> page.
                Hosts are responsible for Matcherino setup, payouts, and dispute resolution for their events.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Accounts &amp; content</h2>
            <p>
                You are responsible for your account credentials and profile information. Do not impersonate other
                players. We may remove accounts or tournament entries that abuse the service or other participants.
            </p>
        </section>

        <section className={classes.section}>
            <h2>Disclaimer</h2>
            <p>
                The site is provided &quot;as is&quot; without warranties. To the extent permitted by law, organizers
                are not liable for third-party payment platforms, lost contributions, scheduling disputes, or game
                client issues outside the website.
            </p>
        </section>

        <p className={classes.contact}>
            Questions: <a href={`mailto:${ORGANIZER_EMAIL}`}>{ORGANIZER_EMAIL}</a> · <Link to="/help">Help</Link> ·{' '}
            <Link to="/privacy">Privacy</Link>
        </p>
    </div>
);

export default Terms;

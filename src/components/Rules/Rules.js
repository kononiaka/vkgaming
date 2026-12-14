import { Link } from 'react-router-dom';

import classes from './Rules.module.css';

const rules = [
    {
        title: 'Registration',
        body:
            'Sign in with Twitch or YouTube, set your profile nickname to match your in-game lobby name, and use one Konoplay account per person. Rosters and player lists may show a small icon for the platform you used to sign in (not your public stream links).'
    },
    {
        title: 'Reporting results',
        body: 'Report match results within 24 hours on the tournament bracket. Both players may submit; the organizer resolves disputes.'
    },
    {
        title: 'Match format',
        body: 'BO-3 cups: first to 2 map wins. Castles and colors recorded on the site must match what was played.'
    },
    {
        title: 'League standings',
        body: 'League and Champions League tables are sorted by points first. If players are tied on points, their direct head-to-head result decides who is higher; if that is still tied, wins and then player name are used.'
    },
    {
        title: 'Scheduling',
        body: 'Players arrange match times via Discord or Telegram. Post agreed times in the cup thread when possible.'
    },
    {
        title: 'Forfeits',
        body: 'Do not forfeit without notifying your opponent and the organizer. Repeated no-shows may be excluded from future cups.'
    },
    {
        title: 'Disputes',
        body: (
            <>
                Contact the organizer on <Link to="/help">Help</Link> channels. Include tournament name, round, and both
                player nicks.
            </>
        )
    },
    {
        title: 'Streams',
        body:
            'Streaming is encouraged. VOD links may be added to match reports in a future update. On platform-themed cups, streaming on the platform you signed in with is encouraged when you can.'
    },
    {
        title: 'Platform cups',
        body:
            'Some cups are advertised as Twitch vs YouTube (or one platform only). The tournament description is the source of truth. Register only if your Konoplay login platform matches the side you are playing for. Using a different provider or a second account to join the wrong side may lead to removal by the organizer. Side rules are enforced by organizers until automated checks exist on the site.'
    },
    {
        title: 'Country flags',
        body: 'Registered players may show a country flag on profiles and player lists. On Twitch or YouTube sign-in, Konoplay detects your country from your connection IP and stores only the two-letter country code (for example PL or UA), not your IP address. You can change or override the flag in your profile settings. VPNs and mobile networks may show the wrong country — pick your country manually if needed.'
    },
    {
        title: 'Prize money',
        body: (
            <>
                Cup prize pools are funded and paid out on external platforms (typically Matcherino). Konoplay shows
                public totals for convenience but does not collect payments or hold prize funds. See{' '}
                <Link to="/terms">Terms</Link>.
            </>
        )
    },
    {
        title: 'Privacy',
        body: (
            <>
                See the full <Link to="/privacy">Privacy Policy</Link>. Contact the organizer via <Link to="/help">Help</Link>{' '}
                to request account removal.
            </>
        )
    }
];

const Rules = () => (
    <div className={`${classes.wrapper} data-page`}>
        <header className={classes.pageHeader}>
            <h1 className={classes.pageTitle}>Cup rules</h1>
            <p className={classes.pageSubtitle}>
                Short rules for Konoplay knockout cups. Special cups may add details in the tournament description. Full
                season ladder rules may differ in future seasons.
            </p>
        </header>

        <ol className={classes.ruleList}>
            {rules.map((rule) => (
                <li key={rule.title} className={classes.ruleItem}>
                    <h2 className={classes.ruleTitle}>{rule.title}</h2>
                    <p className={classes.ruleBody}>{rule.body}</p>
                </li>
            ))}
        </ol>
    </div>
);

export default Rules;

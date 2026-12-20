import { Link } from 'react-router-dom';

import classes from './Help.module.css';

import discordIcon from '../../UI/ModalHelp/discord.png';
import telegramIcon from '../../UI/ModalHelp/tg_bcg.png';
import youtubeIcon from '../../UI/ModalHelp/youtube.png';

const TELEGRAM_URL = process.env.REACT_APP_TELEGRAM_URL || 'https://t.me/vkgamingplay';

const channels = [
    {
        name: 'Discord',
        description: 'Best for tournament questions, match disputes, and quick replies.',
        href: 'https://discord.gg/9edXZJZZ',
        label: 'Join our Discord',
        icon: discordIcon
    },
    {
        name: 'Telegram',
        description: 'Match announcements, tournament updates, and direct messages with the team.',
        href: TELEGRAM_URL,
        label: 'Join @vkgamingplay',
        icon: telegramIcon
    },
    {
        name: 'YouTube',
        description: 'Streams, highlights, and tournament coverage.',
        href: 'https://www.youtube.com/channel/UCtATty8dW9ryDyrICQ63aqQ',
        label: 'Follow on YouTube',
        icon: youtubeIcon
    }
];

const Help = () => (
    <div className={`${classes.wrapper} data-page`}>
        <header className={classes.pageHeader}>
            <div>
                <h1 className={classes.pageTitle}>Help</h1>
                <p className={classes.pageSubtitle}>
                    Questions about tournaments or accounts? Reach out below. Konoplay does not handle cup money — prize
                    pools are on Matcherino; creator tips are on <Link to="/support">Support</Link>. Cup rules:{' '}
                    <Link to="/rules">Rules</Link> · <Link to="/terms">Terms</Link> · <Link to="/privacy">Privacy</Link>
                    .
                </p>
            </div>
        </header>

        <section className={classes.infoPanel}>
            <p className={classes.infoLead}>
                For account issues, include your konoplay nickname. For Matcherino or tip refunds, contact Matcherino,
                Buy Me a Coffee, Donation Alerts, or MonoBank directly — konoplay cannot reverse third-party charges.
            </p>
        </section>

        <section className={classes.bugReportSection} id="report-bug" aria-labelledby="helpReportBugTitle">
            <div className={classes.bugReportCard}>
                <div className={classes.bugReportIcon} aria-hidden>
                    🐛
                </div>
                <div className={classes.bugReportBody}>
                    <h2 id="helpReportBugTitle" className={classes.bugReportName}>
                        Report a bug
                    </h2>
                    <p className={classes.bugReportDesc}>
                        Something broken on the site? Open the bug form — we attach the page URL and browser info
                        automatically. Sign in if the issue affects your account.
                    </p>
                    <p className={classes.bugReportHint}>
                        During a <strong>HotA pilot cup</strong>, use <strong>Report bug</strong> on the tournament page
                        so we get cup and match context too.
                    </p>
                    <Link to="/report-bug" className={classes.bugReportCta}>
                        Open bug report form
                    </Link>
                </div>
            </div>
        </section>

        <h2 className={classes.channelsHeading}>Community &amp; contact</h2>
        <ul className={classes.channelList}>
            {channels.map((channel) => (
                <li key={channel.name} className={classes.channelItem}>
                    <img src={channel.icon} alt="" className={classes.channelIcon} />
                    <div className={classes.channelBody}>
                        <h2 className={classes.channelName}>{channel.name}</h2>
                        <p className={classes.channelDesc}>{channel.description}</p>
                        <a href={channel.href} target="_blank" rel="noreferrer" className={classes.channelLink}>
                            {channel.label}
                        </a>
                    </div>
                </li>
            ))}
        </ul>
    </div>
);

export default Help;

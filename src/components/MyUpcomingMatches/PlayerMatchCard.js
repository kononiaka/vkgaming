import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale-context';
import { getTournamentMatchLink } from '../../utils/tournamentBracketNavigation';
import MatchScheduleActions from './MatchScheduleActions';
import classes from './PlayerMatchCard.module.css';

const OpponentContactRow = ({ contacts, opponentName, profilePath }) => {
    const { t } = useLocale();
    const hasTelegram = Boolean(contacts?.telegramHref);
    const hasTwitch = Boolean(contacts?.twitchHref);

    if (!hasTelegram && !hasTwitch) {
        return (
            <p className={classes.contactHint}>
                {t('myMatches.contacts.opponentEmpty')}{' '}
                <Link to="/profile" className={classes.inlineLink}>
                    {t('myMatches.contacts.fillProfile')}
                </Link>
            </p>
        );
    }

    return (
        <div className={classes.contacts}>
            <span className={classes.contactLabel}>
                {t('myMatches.contacts.opponent', { name: opponentName })}
            </span>
            <div className={classes.contactActions}>
                {hasTelegram ? (
                    <a
                        href={contacts.telegramHref}
                        target="_blank"
                        rel="noreferrer"
                        className={classes.contactBtn}
                    >
                        Telegram
                    </a>
                ) : null}
                {hasTwitch ? (
                    <a href={contacts.twitchHref} target="_blank" rel="noreferrer" className={classes.contactBtn}>
                        Twitch
                    </a>
                ) : null}
            </div>
            <Link to={profilePath || '/profile'} className={classes.contactFootnote}>
                {t('myMatches.contacts.manageYours')}
            </Link>
        </div>
    );
};

const formatBoLabel = (type) => {
    if (type === 'bo-3') {
        return 'Bo3';
    }
    if (type === 'bo-5') {
        return 'Bo5';
    }
    return 'Bo1';
};

const PlayerMatchCard = ({ match, tournamentsById, onScheduleUpdated, showScheduleActions = true }) => {
    const { t } = useLocale();
    const opponentContacts = match.opponentContacts || {};
    const metaParts = [
        match.tournamentName,
        match.stageLabel,
        match.mapLabel,
        formatBoLabel(match.type)
    ].filter(Boolean);

    return (
        <article className={classes.card}>
            <div className={classes.header}>
                <div>
                    <p className={classes.kicker}>{t('myMatches.card.vs', { name: match.opponentName })}</p>
                    <p className={classes.meta}>{metaParts.join(' · ')}</p>
                </div>
                {match.variant === 'live' ? (
                    <span className={classes.liveBadge}>{t('myMatches.card.live')}</span>
                ) : null}
            </div>

            <OpponentContactRow
                contacts={opponentContacts}
                opponentName={match.opponentName}
                profilePath="/profile"
            />

            {showScheduleActions ? (
                <MatchScheduleActions
                    match={match}
                    tournamentsById={tournamentsById}
                    onUpdated={onScheduleUpdated}
                />
            ) : null}

            <div className={classes.footer}>
                <Link to={getTournamentMatchLink(match)} className={classes.openMatch}>
                    {t('myMatches.card.openMatch')}
                </Link>
            </div>
        </article>
    );
};

export default PlayerMatchCard;
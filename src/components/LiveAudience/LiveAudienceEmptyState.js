import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale-context';
import classes from './LiveAudienceEmptyState.module.css';

const VARIANT_KEY = {
    'gazette-home': 'gazetteHome',
    'match-center': 'matchCenter',
    'live-arena': 'liveArena',
    leaderboard: 'leaderboard',
    'prize-pool': 'prizePool'
};

const LiveAudienceEmptyState = ({ variant = 'match-center', tone = 'parchment', className = '' }) => {
    const { t } = useLocale();
    const keyRoot = VARIANT_KEY[variant] || VARIANT_KEY['match-center'];

    const actionTo =
        variant === 'live-arena'
            ? '/tournaments/homm3?status=started'
            : variant === 'prize-pool'
              ? '/support'
              : variant === 'leaderboard'
                ? '/tournaments/homm3'
                : '/tournaments/homm3?status=registration';

    const toneClass = tone === 'scene' ? classes.toneScene : classes.toneParchment;

    return (
        <div className={`${classes.frame} ${toneClass} ${className}`.trim()} role="status">
            <article className={classes.paper}>
                <p className={classes.kicker}>{t(`liveAudience.${keyRoot}.kicker`)}</p>
                <h3 className={classes.title}>{t(`liveAudience.${keyRoot}.title`)}</h3>
                <p className={classes.body}>{t(`liveAudience.${keyRoot}.body`)}</p>
                <Link to={actionTo} className={classes.action}>
                    {t(`liveAudience.${keyRoot}.action`)} →
                </Link>
            </article>
        </div>
    );
};

export default LiveAudienceEmptyState;
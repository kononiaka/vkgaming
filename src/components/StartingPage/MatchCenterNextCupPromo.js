import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale-context';
import classes from './MatchCenterNextCupPromo.module.css';

const MatchCenterNextCupPromo = ({ cup }) => {
    const { t } = useLocale();

    if (!cup?.id || !cup?.tournament) {
        return null;
    }

    const { tournament, id } = cup;
    const maxPlayers = Number(tournament.maxPlayers) || 0;
    const confirmed = Object.values(tournament.players || {}).filter(Boolean).length;
    const slotsLabel =
        maxPlayers > 0 ? t('home.matchCenter.nextCupSlots', { confirmed, max: maxPlayers }) : `${confirmed}`;

    return (
        <article className={classes.promo} role="status">
            <p className={classes.kicker}>{t('home.matchCenter.nextCupKicker')}</p>
            <h3 className={classes.title}>{tournament.name}</h3>
            <p className={classes.meta}>{slotsLabel}</p>
            <Link to={`/tournaments/homm3/${id}`} className={classes.cta}>
                {t('home.matchCenter.nextCupCta')} →
            </Link>
        </article>
    );
};

export default MatchCenterNextCupPromo;
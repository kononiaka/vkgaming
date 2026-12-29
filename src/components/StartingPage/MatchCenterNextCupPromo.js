import { Link } from 'react-router-dom';
import rampartImg from '../../image/castles/rampart.jpeg';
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
            <div className={classes.visual} aria-hidden="true">
                <img className={classes.mapArt} src={rampartImg} alt="" />
                <div className={classes.visualWash} />
            </div>
            <div className={classes.copy}>
                <p className={classes.kicker}>{t('home.matchCenter.nextCupKicker')}</p>
                <h3 className={classes.title}>{tournament.name}</h3>
                <p className={classes.meta}>{slotsLabel}</p>
                <Link to={`/tournaments/homm3/${id}`} className={classes.cta}>
                    {t('home.matchCenter.nextCupCta')} →
                </Link>
            </div>
        </article>
    );
};

export default MatchCenterNextCupPromo;
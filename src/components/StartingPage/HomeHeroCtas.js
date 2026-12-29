import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthContext from '../../store/auth-context';
import { useAddTournament } from '../../store/add-tournament-context';
import { useHostPlanModal } from '../../context/host-plan-modal-context';
import { useLocale } from '../../i18n/locale-context';
import { fetchSeasons } from '../../api/seasons';
import { seasonDisplayName } from '../../utils/seasonData';
import classes from './HomeHeroCtas.module.css';

const pickFeaturedSeason = (seasons) => {
    if (!Array.isArray(seasons) || seasons.length === 0) {
        return null;
    }
    const active = seasons.find((season) => season?.status === 'active');
    return active || seasons[0];
};

const HomeHeroCtas = () => {
    const authCtx = useContext(AuthContext);
    const { openAddTournament } = useAddTournament();
    const { openHostPlanModal } = useHostPlanModal();
    const { t } = useLocale();
    const [seasonLabel, setSeasonLabel] = useState('');

    useEffect(() => {
        let cancelled = false;
        fetchSeasons()
            .then((seasons) => {
                if (cancelled) {
                    return;
                }
                const featured = pickFeaturedSeason(seasons);
                const name = seasonDisplayName(featured) || featured?.id || '';
                setSeasonLabel(name);
            })
            .catch(() => {
                if (!cancelled) {
                    setSeasonLabel('');
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleCreateCup = () => {
        if (authCtx.isLogged) {
            openAddTournament();
            return;
        }
        openHostPlanModal();
    };

    return (
        <header className={classes.hero} aria-label="Konoplay homepage">
            <div className={classes.copy}>
                <h1 className={classes.title}>{t('home.hero.title')}</h1>
                <p className={classes.subtitle}>{t('home.hero.subtitle')}</p>
            </div>
            <div className={classes.side}>
                {seasonLabel ? (
                    <Link to="/leaderboard" className={classes.seasonBadge}>
                        {t('home.hero.seasonBadge', { season: seasonLabel })}
                    </Link>
                ) : null}
                <div className={classes.actions}>
                    <Link to="/tournaments/homm3" className={classes.primaryBtn}>
                        {t('home.hero.findTournament')}
                    </Link>
                    <button type="button" className={classes.secondaryBtn} onClick={handleCreateCup}>
                        {t('home.hero.createTournament')}
                    </button>
                </div>
            </div>
        </header>
    );
};

export default HomeHeroCtas;

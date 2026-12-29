import { useContext } from 'react';
import { Link } from 'react-router-dom';
import AuthContext from '../../store/auth-context';
import { useAddTournament } from '../../store/add-tournament-context';
import { useHostPlanModal } from '../../context/host-plan-modal-context';
import { useLocale } from '../../i18n/locale-context';
import classes from './HomeHeroCtas.module.css';

const HomeHeroCtas = () => {
    const authCtx = useContext(AuthContext);
    const { openAddTournament } = useAddTournament();
    const { openHostPlanModal } = useHostPlanModal();
    const { t } = useLocale();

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
                <p className={classes.kicker}>{t('home.hero.kicker')}</p>
                <h1 className={classes.title}>{t('home.hero.title')}</h1>
                <p className={classes.subtitle}>{t('home.hero.subtitle')}</p>
            </div>
            <div className={classes.actions}>
                <Link to="/tournaments/homm3" className={classes.primaryBtn}>
                    {t('home.hero.findTournament')}
                </Link>
                <button type="button" className={classes.secondaryBtn} onClick={handleCreateCup}>
                    {t('home.hero.createTournament')}
                </button>
            </div>
        </header>
    );
};

export default HomeHeroCtas;

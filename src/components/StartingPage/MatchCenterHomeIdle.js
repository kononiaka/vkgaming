import { Link } from 'react-router-dom';
import towerImg from '../../image/castles/tower.jpeg';
import { useLocale } from '../../i18n/locale-context';
import classes from './MatchCenterHomeIdle.module.css';

const MatchCenterHomeIdle = () => {
    const { t } = useLocale();

    return (
        <article className={classes.scene} role="status">
            <div className={classes.visual} aria-hidden="true">
                <img className={classes.mapArt} src={towerImg} alt="" />
                <div className={classes.visualWash} />
            </div>
            <div className={classes.copy}>
                <p className={classes.kicker}>{t('home.matchCenter.idleKicker')}</p>
                <h3 className={classes.title}>{t('home.matchCenter.idleTitle')}</h3>
                <p className={classes.body}>{t('home.matchCenter.idleBody')}</p>
                <div className={classes.actions}>
                    <Link to="/tournaments/homm3?status=registration" className={classes.primaryCta}>
                        {t('home.matchCenter.idleCtaCups')}
                    </Link>
                    <Link to="/gazette" className={classes.secondaryCta}>
                        {t('home.matchCenter.idleCtaGazette')}
                    </Link>
                </div>
            </div>
        </article>
    );
};

export default MatchCenterHomeIdle;
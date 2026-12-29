import { Link } from 'react-router-dom';
import { COMMUNITY_PARTNERS } from '../../config/communityPartners';
import { useLocale } from '../../i18n/locale-context';
import classes from './PartnersAndStreamers.module.css';

const partnerRoleKey = (partnerId) => `home.partners.role.${partnerId}`;

const PartnersAndStreamers = () => {
    const { t } = useLocale();

    return (
        <section className={classes.wrap} aria-label="Partners and streamers">
            <h2 className={classes.heading}>{t('home.partners.title')}</h2>
            <div className={classes.rail}>
                {COMMUNITY_PARTNERS.map((partner) => {
                    const roleKey = partnerRoleKey(partner.id);
                    const role = t(roleKey) !== roleKey ? t(roleKey) : partner.role;
                    return (
                        <a
                            key={partner.id}
                            className={classes.chip}
                            href={partner.href}
                            target="_blank"
                            rel="noreferrer noopener"
                        >
                            {partner.logoUrl ? (
                                <img
                                    className={classes.logo}
                                    src={partner.logoUrl}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                />
                            ) : (
                                <span className={classes.logoFallback} aria-hidden="true">
                                    {partner.name.charAt(0)}
                                </span>
                            )}
                            <span className={classes.chipCopy}>
                                <span className={classes.name}>
                                    {partner.id === 'konoplay-telegram' ? t('home.partners.telegramHandle') : partner.name}
                                </span>
                                {role ? <span className={classes.role}>{role}</span> : null}
                            </span>
                        </a>
                    );
                })}
                <Link to="/leaderboard" className={`${classes.chip} ${classes.chipLink}`}>
                    <span className={classes.logoFallback} aria-hidden="true">
                        Σ
                    </span>
                    <span className={classes.chipCopy}>
                        <span className={classes.name}>{t('home.partners.seasonArchive')}</span>
                        <span className={classes.role}>{t('home.partners.seasonArchiveHint')}</span>
                    </span>
                </Link>
                <Link to="/tournaments/homm3?scope=archive" className={`${classes.chip} ${classes.chipLink}`}>
                    <span className={classes.logoFallback} aria-hidden="true">
                        ▣
                    </span>
                    <span className={classes.chipCopy}>
                        <span className={classes.name}>{t('tournaments.scope.archive')}</span>
                        <span className={classes.role}>{t('home.partners.cupArchiveHint')}</span>
                    </span>
                </Link>
            </div>
        </section>
    );
};

export default PartnersAndStreamers;
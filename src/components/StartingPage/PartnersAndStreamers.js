import { COMMUNITY_PARTNERS, hasCommunityPartners } from '../../config/communityPartners';
import { useLocale } from '../../i18n/locale-context';
import classes from './PartnersAndStreamers.module.css';

const PartnersAndStreamers = () => {
    const { t } = useLocale();

    if (!hasCommunityPartners()) {
        return null;
    }

    const centered = COMMUNITY_PARTNERS.length <= 3;

    return (
        <section className={classes.wrap} aria-label="Partners and streamers">
            <h2 className={classes.title}>{t('home.partners.title')}</h2>
            <ul className={`${classes.grid} ${centered ? classes.gridCentered : ''}`.trim()}>
                {COMMUNITY_PARTNERS.map((partner) => (
                    <li key={partner.id}>
                        <a className={classes.card} href={partner.href} target="_blank" rel="noreferrer noopener">
                            {partner.logoUrl ? (
                                <img
                                    className={classes.logo}
                                    src={partner.logoUrl}
                                    alt={partner.name}
                                    loading="lazy"
                                    decoding="async"
                                />
                            ) : (
                                <span className={classes.logoFallback} aria-hidden="true">
                                    {partner.name.charAt(0)}
                                </span>
                            )}
                            <span className={classes.name}>{partner.name}</span>
                            {partner.role ? <span className={classes.role}>{partner.role}</span> : null}
                        </a>
                    </li>
                ))}
            </ul>
        </section>
    );
};

export default PartnersAndStreamers;

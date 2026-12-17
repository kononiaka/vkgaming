import { resolveHostOrganizerBadge } from '../../utils/hostOrganizerBadge';
import classes from './HostOrganizerBadge.module.css';

const HostOrganizerBadge = ({
    entitlements = null,
    hostPlanTier = null,
    isTournamentOrganizer = false,
    className = '',
    now
}) => {
    const meta = resolveHostOrganizerBadge({
        entitlements,
        hostPlanTier,
        isTournamentOrganizer,
        now
    });

    if (!meta.show) {
        return null;
    }

    const variantClass = meta.variant === 'pro' ? classes.pro : classes.host;

    return (
        <span
            className={`${classes.badge} ${variantClass} ${className}`.trim()}
            title={meta.title}
            aria-label={meta.title}
        >
            <span className={classes.star} aria-hidden>
                ★
            </span>
        </span>
    );
};

export default HostOrganizerBadge;

import { useHostPlanModal } from '../../context/host-plan-modal-context';
import classes from './HostPlansEntry.module.css';

const HostPlansEntry = ({ variant = 'card' }) => {
    const { openHostPlanModal } = useHostPlanModal();
    const isCompact = variant === 'compact';

    return (
        <section className={isCompact ? classes.strip : classes.section} aria-label="Tournament host plans">
            <div className={classes.copy}>
                <p className={classes.eyebrow}>Tournament management</p>
                <h3 className={classes.title}>Host plans &amp; passes</h3>
                {!isCompact ? (
                    <p className={classes.text}>
                        Standard and All-Access tournament software passes and the Pro organizer subscription — not
                        entry fees or prize pools.
                    </p>
                ) : (
                    <p className={classes.textCompact}>
                        View pass balances, Pro status, and Polar checkout for organizer tools.
                    </p>
                )}
            </div>
            <button
                type="button"
                className={classes.btn}
                onClick={() => openHostPlanModal()}
            >
                {isCompact ? 'Open host plans' : 'Host plans / passes'}
            </button>
        </section>
    );
};

export default HostPlansEntry;
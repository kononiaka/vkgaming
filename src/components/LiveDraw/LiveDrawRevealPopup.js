import StarsComponent from '../Stars/Stars';
import classes from './LiveDraw.module.css';

const LiveDrawRevealPopup = ({ name, stars }) => {
    if (!name) {
        return null;
    }

    return (
        <div className={classes.revealPopup} role="status" aria-live="polite">
            <p className={classes.revealPopupKicker}>Drawn</p>
            <p className={classes.revealPopupName}>{name}</p>
            {stars > 0 ? (
                <span className={classes.revealPopupStars}>
                    <StarsComponent stars={stars} />
                </span>
            ) : (
                <p className={classes.revealPopupNoStars}>No star rating on file</p>
            )}
        </div>
    );
};

export default LiveDrawRevealPopup;

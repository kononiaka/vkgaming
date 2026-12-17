import StarsComponent from '../Stars/Stars';
import classes from './LiveDraw.module.css';

const PreviewSlot = ({ name, starsByName }) => {
    if (name === 'TBD') {
        return <span className={classes.previewSlot}>{name}</span>;
    }
    const stars = starsByName?.[name];
    return (
        <span className={`${classes.previewSlot} ${classes.slotFilled}`}>
            <span className={classes.previewSlotName}>{name}</span>
            {stars > 0 ? (
                <span className={classes.previewSlotStars}>
                    <StarsComponent stars={stars} />
                </span>
            ) : null}
        </span>
    );
};

const LiveDrawBracketPreview = ({ pairs = [], starsByName = {}, championsLeague = false }) => {
    if (championsLeague) {
        return (
            <div className={classes.previewPanel}>
                <h3 className={classes.previewTitle}>Group draw</h3>
                <p className={classes.subtitle}>Follow the wheel to fill group slots.</p>
            </div>
        );
    }

    return (
        <div className={classes.previewPanel}>
            <h3 className={classes.previewTitle}>Bracket preview</h3>
            {pairs.map((pair, index) => (
                <div key={`match-${index}`} className={classes.pairRow}>
                    <PreviewSlot name={pair[0]} starsByName={starsByName} />
                    <span className={classes.pairVs}>vs</span>
                    <PreviewSlot name={pair[1]} starsByName={starsByName} />
                </div>
            ))}
        </div>
    );
};

export default LiveDrawBracketPreview;

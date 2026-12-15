import classes from './LiveDraw.module.css';

const LiveDrawBracketPreview = ({ pairs = [], championsLeague = false }) => {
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
                    <span className={pair[0] !== 'TBD' ? classes.slotFilled : ''}>{pair[0]}</span>
                    <span className={classes.subtitle}>vs</span>
                    <span className={pair[1] !== 'TBD' ? classes.slotFilled : ''}>{pair[1]}</span>
                </div>
            ))}
        </div>
    );
};

export default LiveDrawBracketPreview;
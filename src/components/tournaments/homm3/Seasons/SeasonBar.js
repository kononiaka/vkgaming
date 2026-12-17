import { countCupsInSeason, seasonDisplayName } from '../../../../utils/seasonData';
import classes from './SeasonBar.module.css';

const SeasonBar = ({ seasons, tournaments, selectedId, onSelect, loadError }) => {
    if (!seasons || seasons.length === 0) {
        return loadError ? <p className={classes.error}>{loadError}</p> : null;
    }

    return (
        <section className={classes.bar} aria-label="Seasons">
            <div className={classes.pills}>
                <button
                    type="button"
                    className={`${classes.pill} ${!selectedId ? classes.pillActive : ''}`}
                    onClick={() => onSelect('')}
                >
                    All cups
                </button>
                {(seasons || []).map((season) => {
                    const count = countCupsInSeason(tournaments, season.id);
                    return (
                        <button
                            key={season.id}
                            type="button"
                            className={`${classes.pill} ${selectedId === season.id ? classes.pillActive : ''}`}
                            onClick={() => onSelect(season.id)}
                        >
                            {seasonDisplayName(season)}
                            <span className={classes.count}>{count}</span>
                        </button>
                    );
                })}
            </div>
            {loadError ? <p className={classes.error}>{loadError}</p> : null}
        </section>
    );
};

export default SeasonBar;

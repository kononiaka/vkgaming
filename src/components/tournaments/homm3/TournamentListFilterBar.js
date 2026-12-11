import {
    DEFAULT_TOURNAMENT_LIST_FILTERS,
    hasActiveTournamentListFilters
} from '../../../utils/tournamentListFilters';
import classes from './TournamentListFilterBar.module.css';

const TournamentListFilterBar = ({
    filters,
    onChange,
    onReset,
    resultCount,
    isAdmin,
    className = ''
}) => {
    const active = hasActiveTournamentListFilters(filters);
    const merged = { ...DEFAULT_TOURNAMENT_LIST_FILTERS, ...filters };

    const update = (patch) => {
        onChange({ ...merged, ...patch });
    };

    return (
        <section className={`${classes.bar} ${className}`.trim()} aria-label="Tournament filters">
            <div className={classes.toolbar}>
                <label className={classes.searchField}>
                    <span className={classes.label}>Search cups</span>
                    <input
                        type="search"
                        value={merged.searchQuery}
                        onChange={(event) => update({ searchQuery: event.target.value })}
                        placeholder="Filter by cup title…"
                        aria-label="Search tournaments by cup title"
                    />
                </label>

                <label className={classes.selectField}>
                    <span className={classes.label}>Status</span>
                    <select
                        value={merged.statusFilter}
                        onChange={(event) => update({ statusFilter: event.target.value })}
                        aria-label="Filter by tournament status"
                    >
                        <option value="all">All statuses</option>
                        <option value="registration">Registration open</option>
                        <option value="started">In progress</option>
                        <option value="finished">Completed</option>
                        {isAdmin ? <option value="registrationFinished">Registration finished</option> : null}
                        {isAdmin ? <option value="live">Live games</option> : null}
                        {isAdmin ? <option value="draft">Private drafts</option> : null}
                    </select>
                </label>

                <label className={classes.selectField}>
                    <span className={classes.label}>Entry</span>
                    <select
                        value={merged.entryFilter}
                        onChange={(event) => update({ entryFilter: event.target.value })}
                        aria-label="Filter by Matcherino link"
                    >
                        <option value="all">All cups</option>
                        <option value="free">Free / No Matcherino link</option>
                        <option value="matcherino">Matcherino linked</option>
                    </select>
                </label>

                <label className={classes.selectField}>
                    <span className={classes.label}>Prize pool</span>
                    <select
                        value={merged.prizeFilter}
                        onChange={(event) => update({ prizeFilter: event.target.value })}
                        aria-label="Filter by prize pool"
                    >
                        <option value="any">Any prize pool</option>
                        <option value="gt0">With prize pool (&gt; $0)</option>
                        <option value="gte10">$10+</option>
                        <option value="gte50">$50+</option>
                    </select>
                </label>

                <label className={classes.selectField}>
                    <span className={classes.label}>ELO gate</span>
                    <select
                        value={merged.ratingFilter}
                        onChange={(event) => update({ ratingFilter: event.target.value })}
                        aria-label="Filter by minimum ELO requirement"
                    >
                        <option value="any">Any ELO requirement</option>
                        <option value="open">Open to all (No min rating)</option>
                        <option value="min500">Min 500+ ELO</option>
                        <option value="min700">Min 700+ ELO</option>
                    </select>
                </label>

                <label className={classes.selectField}>
                    <span className={classes.label}>Format</span>
                    <select
                        value={merged.formatFilter}
                        onChange={(event) => update({ formatFilter: event.target.value })}
                        aria-label="Filter by tournament format"
                    >
                        <option value="all">All formats</option>
                        <option value="single">Single Elimination</option>
                        <option value="double">Double Elimination</option>
                        <option value="swissLeague">Swiss / League</option>
                    </select>
                </label>

                <label className={classes.checkField}>
                    <input
                        type="checkbox"
                        checked={merged.openSlotsOnly}
                        onChange={(event) => update({ openSlotsOnly: event.target.checked })}
                    />
                    <span>Has open slots</span>
                </label>

                {active ? (
                    <button type="button" className={classes.resetBtn} onClick={onReset}>
                        Reset filters
                    </button>
                ) : null}
            </div>

            <div className={classes.metaRow}>
                <span className={classes.resultCount}>
                    {resultCount === 1 ? '1 cup matches' : `${resultCount} cups match`}
                </span>
                <span className={classes.hint}>
                    Matcherino-linked cups use the external bounty balance when available.
                </span>
            </div>
        </section>
    );
};

export default TournamentListFilterBar;
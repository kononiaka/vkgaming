import { useEffect, useState } from 'react';
import { DEFAULT_TOURNAMENT_LIST_FILTERS, hasActiveTournamentListFilters } from '../../../utils/tournamentListFilters';
import { useLocale } from '../../../i18n/locale-context';
import classes from './TournamentListFilterBar.module.css';

const TournamentListFilterBar = ({ filters, onChange, onReset, resultCount, isAdmin, className = '' }) => {
    const { t } = useLocale();
    const active = hasActiveTournamentListFilters(filters);
    const merged = { ...DEFAULT_TOURNAMENT_LIST_FILTERS, ...filters };
    const [open, setOpen] = useState(() => active);

    useEffect(() => {
        if (active) {
            setOpen(true);
        }
    }, [active]);

    const update = (patch) => {
        onChange({ ...merged, ...patch });
    };

    const resultLabel =
        resultCount === 1 ? t('tournaments.filters.resultOne') : t('tournaments.filters.resultMany', { count: resultCount });

    return (
        <section className={`${classes.bar} ${className}`.trim()} aria-label="Tournament filters">
            <div className={classes.headerRow}>
                <button
                    type="button"
                    className={classes.toggleBtn}
                    aria-expanded={open}
                    aria-controls="tournament-list-filters-panel"
                    onClick={() => setOpen((value) => !value)}
                >
                    <span className={classes.toggleLabel}>{t('tournaments.filters.toggle')}</span>
                    {active ? <span className={classes.activeBadge}>{t('tournaments.filters.active')}</span> : null}
                    <span className={`${classes.chevron} ${open ? classes.chevronOpen : ''}`} aria-hidden="true" />
                </button>

                <span className={classes.resultCount}>{resultLabel}</span>

                {active ? (
                    <button type="button" className={classes.resetBtn} onClick={onReset}>
                        {t('tournaments.filters.reset')}
                    </button>
                ) : null}
            </div>

            <div
                id="tournament-list-filters-panel"
                className={`${classes.collapse} ${open ? classes.collapseOpen : ''}`}
                aria-hidden={!open}
                inert={!open ? '' : undefined}
            >
                <div className={classes.collapseInner}>
                    <div className={classes.toolbar}>
                        <label className={classes.searchField}>
                            <span className={classes.label}>{t('tournaments.filters.search')}</span>
                            <input
                                type="search"
                                value={merged.searchQuery}
                                onChange={(event) => update({ searchQuery: event.target.value })}
                                placeholder={t('tournaments.filters.searchPlaceholder')}
                                aria-label={t('tournaments.filters.search')}
                            />
                        </label>

                        <label className={classes.selectField}>
                            <span className={classes.label}>{t('tournaments.filters.status')}</span>
                            <select
                                value={merged.statusFilter}
                                onChange={(event) => update({ statusFilter: event.target.value })}
                                aria-label={t('tournaments.filters.status')}
                            >
                                <option value="all">{t('tournaments.filters.status.all')}</option>
                                <option value="registration">{t('tournaments.filters.status.registration')}</option>
                                <option value="started">{t('tournaments.filters.status.started')}</option>
                                <option value="finished">{t('tournaments.filters.status.finished')}</option>
                                {isAdmin ? (
                                    <option value="registrationFinished">
                                        {t('tournaments.filters.status.registrationFinished')}
                                    </option>
                                ) : null}
                                {isAdmin ? <option value="live">{t('tournaments.filters.status.live')}</option> : null}
                                {isAdmin ? <option value="draft">{t('tournaments.filters.status.draft')}</option> : null}
                            </select>
                        </label>

                        <label className={classes.selectField}>
                            <span className={classes.label}>{t('tournaments.filters.entry')}</span>
                            <select
                                value={merged.entryFilter}
                                onChange={(event) => update({ entryFilter: event.target.value })}
                                aria-label={t('tournaments.filters.entry')}
                            >
                                <option value="all">{t('tournaments.filters.entry.all')}</option>
                                <option value="free">{t('tournaments.filters.entry.free')}</option>
                                <option value="matcherino">{t('tournaments.filters.entry.matcherino')}</option>
                            </select>
                        </label>

                        <label className={classes.selectField}>
                            <span className={classes.label}>{t('tournaments.filters.prize')}</span>
                            <select
                                value={merged.prizeFilter}
                                onChange={(event) => update({ prizeFilter: event.target.value })}
                                aria-label={t('tournaments.filters.prize')}
                            >
                                <option value="any">{t('tournaments.filters.prize.any')}</option>
                                <option value="gt0">{t('tournaments.filters.prize.gt0')}</option>
                                <option value="gte10">{t('tournaments.filters.prize.gte10')}</option>
                                <option value="gte50">{t('tournaments.filters.prize.gte50')}</option>
                            </select>
                        </label>

                        <label className={classes.selectField}>
                            <span className={classes.label}>{t('tournaments.filters.rating')}</span>
                            <select
                                value={merged.ratingFilter}
                                onChange={(event) => update({ ratingFilter: event.target.value })}
                                aria-label={t('tournaments.filters.rating')}
                            >
                                <option value="any">{t('tournaments.filters.rating.any')}</option>
                                <option value="open">{t('tournaments.filters.rating.open')}</option>
                                <option value="min500">{t('tournaments.filters.rating.min500')}</option>
                                <option value="min700">{t('tournaments.filters.rating.min700')}</option>
                            </select>
                        </label>

                        <label className={classes.selectField}>
                            <span className={classes.label}>{t('tournaments.filters.format')}</span>
                            <select
                                value={merged.formatFilter}
                                onChange={(event) => update({ formatFilter: event.target.value })}
                                aria-label={t('tournaments.filters.format')}
                            >
                                <option value="all">{t('tournaments.filters.format.all')}</option>
                                <option value="single">{t('tournaments.filters.format.single')}</option>
                                <option value="double">{t('tournaments.filters.format.double')}</option>
                                <option value="swissLeague">{t('tournaments.filters.format.swissLeague')}</option>
                                <option value="showmatch">{t('tournaments.filters.format.showmatch')}</option>
                            </select>
                        </label>

                        <label className={classes.checkField}>
                            <input
                                type="checkbox"
                                checked={merged.openSlotsOnly}
                                onChange={(event) => update({ openSlotsOnly: event.target.checked })}
                            />
                            <span>{t('tournaments.filters.openSlots')}</span>
                        </label>
                    </div>

                    <p className={classes.hint}>{t('tournaments.filters.matcherinoHint')}</p>
                </div>
            </div>
        </section>
    );
};

export default TournamentListFilterBar;
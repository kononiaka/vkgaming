import { useLocale } from '../../../i18n/locale-context';
import classes from './TournamentListScopeTabs.module.css';

const TournamentListScopeTabs = ({ scope, archiveYear, archiveYears, onScopeChange, onArchiveYearChange }) => {
    const { t } = useLocale();

    return (
    <section className={classes.bar} aria-label="Tournament catalog">
        <div className={classes.tabs} role="tablist" aria-label="Active or archive">
            <button
                type="button"
                role="tab"
                aria-selected={scope === 'active'}
                className={`${classes.tab} ${scope === 'active' ? classes.tabActive : ''}`}
                onClick={() => onScopeChange('active')}
            >
                {t('tournaments.scope.active')}
            </button>
            <button
                type="button"
                role="tab"
                aria-selected={scope === 'archive'}
                className={`${classes.tab} ${scope === 'archive' ? classes.tabActive : ''}`}
                onClick={() => onScopeChange('archive')}
            >
                {t('tournaments.scope.archive')}
            </button>
        </div>
        {scope === 'archive' && archiveYears.length > 0 ? (
            <label className={classes.yearField}>
                <span className={classes.yearLabel}>{t('tournaments.scope.year')}</span>
                <select
                    value={archiveYear}
                    onChange={(event) => onArchiveYearChange(event.target.value)}
                    aria-label="Filter archive by year"
                >
                    <option value="all">{t('tournaments.scope.allYears')}</option>
                    {archiveYears.map((year) => (
                        <option key={year} value={String(year)}>
                            {year}
                        </option>
                    ))}
                </select>
            </label>
        ) : null}
    </section>
    );
};

export default TournamentListScopeTabs;

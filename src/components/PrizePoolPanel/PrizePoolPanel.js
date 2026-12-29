import { useContext, useEffect, useState } from 'react';
import { useIncludeDemoContent } from '../../context/demo-view-mode-context';
import LiveAudienceEmptyState from '../LiveAudience/LiveAudienceEmptyState';
import { Link } from 'react-router-dom';
import { fetchLiveTournamentPrizePools } from '../../utils/prizePoolData';
import AddTournamentContext from '../../store/add-tournament-context';
import classes from './PrizePoolPanel.module.css';
import PrizePoolPanelItem from './PrizePoolPanelItem';
import { useLocale } from '../../i18n/locale-context';

const PrizePoolPanel = ({
    compact = false,
    layered = false,
    emptyTone = 'parchment',
    className = '',
    showSupportButton = true,
    showNote = true
}) => {
    const { t } = useLocale();
    const includeDemo = useIncludeDemoContent();
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const { openAddTournament, isAddTournamentDisabled, addTournamentHint } = useContext(AddTournamentContext);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setLoading(true);
            try {
                const pools = await fetchLiveTournamentPrizePools({ includeDemo });
                if (!cancelled) {
                    setEntries(pools);
                }
            } catch (error) {
                console.error('Failed to load prize pools:', error);
                if (!cancelled) {
                    setEntries([]);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        load();
        const interval = setInterval(load, 120000);

        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [includeDemo]);

    const rootClass = [classes.panel, compact ? classes.compact : '', layered ? classes.layered : '', className]
        .filter(Boolean)
        .join(' ');
    const supportBtnClass = layered ? `${classes.supportBtn} ${classes.supportBtnSubtle}` : classes.supportBtn;
    const showAddTournamentButton = showSupportButton && !loading && entries.length === 0;

    return (
        <section className={rootClass} aria-label={t('prizePool.panelAria')}>
            <div className={classes.panelHeader}>
                <h2 className={classes.title}>{t('card.prizePool')}</h2>
                {showSupportButton ? (
                    <div className={classes.headerActions}>
                        {showAddTournamentButton && (
                            <button
                                type="button"
                                className={supportBtnClass}
                                onClick={openAddTournament}
                                disabled={isAddTournamentDisabled}
                                title={addTournamentHint}
                            >
                                {t('tournaments.page.add')}
                            </button>
                        )}
                        <Link to="/support" className={supportBtnClass}>
                            {t('nav.support')}
                        </Link>
                    </div>
                ) : null}
            </div>

            {loading ? (
                <p className={classes.loading}>{t('prizePool.loading')}</p>
            ) : entries.length === 0 ? (
                <LiveAudienceEmptyState variant="prize-pool" tone={emptyTone} />
            ) : (
                <div className={classes.list}>
                    {entries.map((entry) => (
                        <PrizePoolPanelItem key={entry.id} entry={entry} />
                    ))}
                </div>
            )}

            {showNote ? <p className={classes.note}>{t('prizePool.disclaimer')}</p> : null}
        </section>
    );
};

export default PrizePoolPanel;

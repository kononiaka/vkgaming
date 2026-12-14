import { useContext, useEffect, useState } from 'react';
import { useIncludeDemoContent } from '../../context/demo-view-mode-context';
import LiveAudienceEmptyState from '../LiveAudience/LiveAudienceEmptyState';
import { Link } from 'react-router-dom';
import { fetchLiveTournamentPrizePools } from '../../utils/prizePoolData';
import AddTournamentContext from '../../store/add-tournament-context';
import classes from './PrizePoolPanel.module.css';
import PrizePoolPanelItem from './PrizePoolPanelItem';

const PrizePoolPanel = ({ compact = false, className = '', showSupportButton = true, showNote = true }) => {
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

    const rootClass = [classes.panel, compact ? classes.compact : '', className].filter(Boolean).join(' ');
    const showAddTournamentButton = showSupportButton && !loading && entries.length === 0;

    return (
        <section className={rootClass} aria-label="Live tournament prize pools">
            <div className={classes.panelHeader}>
                <h2 className={classes.title}>Prize pool</h2>
                {showSupportButton ? (
                    <div className={classes.headerActions}>
                        {showAddTournamentButton && (
                            <button
                                type="button"
                                className={classes.supportBtn}
                                onClick={openAddTournament}
                                disabled={isAddTournamentDisabled}
                                title={addTournamentHint}
                            >
                                Add tournament
                            </button>
                        )}
                        <Link to="/support" className={classes.supportBtn}>
                            Support
                        </Link>
                    </div>
                ) : null}
            </div>

            {loading ? (
                <p className={classes.loading}>Loading prize pools…</p>
            ) : entries.length === 0 ? (
                <LiveAudienceEmptyState variant="prize-pool" />
            ) : (
                <div className={classes.list}>
                    {entries.map((entry) => (
                        <PrizePoolPanelItem key={entry.id} entry={entry} />
                    ))}
                </div>
            )}

            {showNote ? (
                <p className={classes.note}>
                    Cup prize pools linked to Matcherino are funded and paid out on Matcherino. KonoPlay does not hold
                    entry fees or prize money.
                </p>
            ) : null}
        </section>
    );
};

export default PrizePoolPanel;

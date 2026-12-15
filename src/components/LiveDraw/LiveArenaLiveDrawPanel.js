import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchActiveLiveDrawTournaments } from '../../api/liveDrawApi';
import { getConfirmedBracketParticipantsObject } from '../../utils/tournamentParticipantStatus';
import LiveDrawCeremony from './LiveDrawCeremony';
import classes from './LiveDraw.module.css';

const LiveArenaLiveDrawPanel = () => {
    const [activeDraws, setActiveDraws] = useState([]);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const draws = await fetchActiveLiveDrawTournaments();
                if (!cancelled) {
                    setActiveDraws(draws);
                }
            } catch (error) {
                console.error('Failed to load live draws', error);
            }
        };
        load();
        const interval = setInterval(load, 5000);
        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, []);

    if (!activeDraws.length) {
        return null;
    }

    return (
        <div className={classes.compactCeremony}>
            <div className={classes.header}>
                <div>
                    <h2 className={classes.title}>Live bracket draw</h2>
                    <p className={classes.subtitle}>Happening now — synced for viewers and streamers.</p>
                </div>
                <Link to={`/tournaments/homm3/${activeDraws[0].tournamentId}`} className={classes.secondaryBtn}>
                    Open cup
                </Link>
            </div>
            {activeDraws.slice(0, 1).map(({ tournamentId, tournament }) => (
                <LiveDrawCeremony
                    key={tournamentId}
                    compact
                    tournamentId={tournamentId}
                    tournament={tournament}
                    players={getConfirmedBracketParticipantsObject(tournament.players || {})}
                    presentationMode={
                        tournament.type?.includes('champions') ? 'champions-league' : 'wheel'
                    }
                />
            ))}
        </div>
    );
};

export default LiveArenaLiveDrawPanel;
import { Link } from 'react-router-dom';
import { getTournamentPrizeLabel } from '../../api/api';
import { useLocale } from '../../i18n/locale-context';
import { getEffectiveTournamentStatus } from '../../utils/tournamentDisplayStatus';
import { buildTournamentListMetaParts } from '../../utils/tournamentListCardMeta';
import { countConfirmedBracketParticipants } from '../../utils/tournamentParticipantStatus';
import classes from './HomeOpenCups.module.css';

const compactPrizeLabel = (tournament) => {
    const label = getTournamentPrizeLabel(tournament);
    if (!label) {
        return null;
    }
    return label.replace(/\s+prize pool$/i, ' pool');
};

const statusLabelForCup = (status, t) => {
    if (status === 'Started!') {
        return t('status.live');
    }
    if (status === 'Registration finished!') {
        return t('status.full');
    }
    if (status === 'Registration Started' || status === 'Registration') {
        return t('status.registration');
    }
    return status;
};

const HomeOpenCups = ({ cups = [] }) => {
    const { t } = useLocale();

    return (
        <section className={classes.wrap} aria-labelledby="home-open-cups-title">
            <div className={classes.header}>
                <div>
                    <h2 id="home-open-cups-title" className={classes.title}>
                        {t('home.cups.title')}
                    </h2>
                </div>
                <Link to="/tournaments/homm3" className={classes.viewAll}>
                    {t('home.cups.viewAll')}
                </Link>
            </div>

            {cups.length === 0 ? (
                <p className={classes.empty}>{t('home.cups.empty')}</p>
            ) : (
                <ul className={classes.list}>
                    {cups.map(({ id, tournament }) => {
                        const effectiveStatus = getEffectiveTournamentStatus(tournament);
                        const metaParts = buildTournamentListMetaParts({
                            statusLabel: statusLabelForCup(effectiveStatus, t),
                            tournament,
                            confirmedCount: countConfirmedBracketParticipants(tournament?.players),
                            maxPlayers: tournament?.maxPlayers,
                            prizeLabel: compactPrizeLabel(tournament),
                            t
                        });

                        return (
                            <li key={id}>
                                <Link to={`/tournaments/homm3/${id}`} className={classes.row}>
                                    <span className={classes.name}>{tournament.name}</span>
                                    <span className={classes.meta}>
                                        {metaParts.map((part, index) => (
                                            <span key={`${part}-${index}`} className={classes.metaPart}>
                                                {index > 0 ? (
                                                    <span className={classes.metaDot} aria-hidden="true">
                                                        ·
                                                    </span>
                                                ) : null}
                                                {part}
                                            </span>
                                        ))}
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};

export default HomeOpenCups;
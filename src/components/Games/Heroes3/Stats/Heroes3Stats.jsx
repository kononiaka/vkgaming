import { FIREBASE_DATABASE_URL } from '../../../../config/firebase';
import { useEffect, useMemo, useState } from 'react';
import { useIncludeDemoContent } from '../../../../context/demo-view-mode-context';
import { isDemoMatchRecord, isDemoTournament } from '../../../../utils/tournamentDemo';
import { Link } from 'react-router-dom';
import { ALL_CASTLES } from '../../../Players/Players';
import { fetchHotaFactions, fetchHotaSummary, HOTA_FACTIONS } from '../../../../api/hotaMeta';
import {
    aggregateCastleStats,
    KONOPLAY_SAMPLE_NOTE_THRESHOLD,
    normalizeKonoplayCastleRows,
    summarizeKonoplayCupTotals
} from '../../../../utils/tournamentMetaStats';
import { normalizeMatchLogGame } from '../../../../utils/matchLogDetails';
import { useLocale } from '../../../../i18n/locale-context';
import { formatCastleDisplayName } from '../../../../utils/castleDisplayName';
import classes from './Heroes3Stats.module.css';

const LINK_PLACEHOLDER = '\u2063';

const insertLink = (text, linkEl) => {
    const parts = text.split(LINK_PLACEHOLDER);
    if (parts.length < 2) {
        return text;
    }
    return (
        <>
            {parts[0]}
            {linkEl}
            {parts[1]}
        </>
    );
};

const getCastleImage = (name) => {
    const match = ALL_CASTLES.find((castle) => castle.name === name);
    return match?.image || null;
};

const Heroes3Stats = () => {
    const { locale, t } = useLocale();
    const includeDemo = useIncludeDemoContent();
    const [castles, setCastles] = useState([]);
    const [inProgressCastles, setInProgressCastles] = useState(new Set());
    const [isLoaded, setIsLoaded] = useState(false);
    const [hotaFactions, setHotaFactions] = useState([]);
    const [hotaSummary, setHotaSummary] = useState(null);
    const [hotaError, setHotaError] = useState('');
    const [hotaLoaded, setHotaLoaded] = useState(false);

    useEffect(() => {
        const fetchCastlesList = async () => {
            try {
                if (includeDemo) {
                    const response = await fetch(`${FIREBASE_DATABASE_URL}/statistic/heroes3/castles.json`);
                    const data = await response.json();

                    const list = Object.entries(data || {}).map(([id, castle]) => ({
                        id,
                        name: id,
                        win: castle.win,
                        lose: castle.lose,
                        total: castle.total
                    }));

                    setCastles(normalizeKonoplayCastleRows(list));
                    return;
                }

                const [gamesResponse, tournamentsResponse] = await Promise.all([
                    fetch(`${FIREBASE_DATABASE_URL}/games/heroes3.json`),
                    fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`)
                ]);
                const gamesData = gamesResponse.ok ? await gamesResponse.json() : {};
                const tournamentsData = tournamentsResponse.ok ? await tournamentsResponse.json() : {};
                const games = Object.entries(gamesData || {}).map(([id, game]) => normalizeMatchLogGame(game, id));
                const liveGames = games.filter((game) => !isDemoMatchRecord(game, tournamentsData));
                const rows = aggregateCastleStats(liveGames);
                setCastles(normalizeKonoplayCastleRows(rows));
            } catch (error) {
                console.error(error);
            }
        };

        const fetchInProgressGames = async () => {
            try {
                const response = await fetch(`${FIREBASE_DATABASE_URL}/tournaments.json`);
                const data = await response.json();
                const castlesInProgress = new Set();

                if (data) {
                    Object.keys(data).forEach((tournamentKey) => {
                        const tournaments = data[tournamentKey];
                        for (const tournament in tournaments) {
                            const tourney = tournaments[tournament];
                            if (!includeDemo && isDemoTournament(tourney, tournament)) {
                                continue;
                            }
                            const pairs = tourney.bracket?.playoffPairs || tourney.playoffPairs;
                            if (pairs && Array.isArray(pairs)) {
                                pairs.forEach((stage) => {
                                    if (Array.isArray(stage)) {
                                        stage.forEach((pair) => {
                                            if (pair.gameStatus === 'In Progress' && pair.castle1 && pair.castle2) {
                                                castlesInProgress.add(pair.castle1);
                                                castlesInProgress.add(pair.castle2);
                                            }
                                            if (pair.games && Array.isArray(pair.games)) {
                                                pair.games.forEach((game) => {
                                                    if (
                                                        game.gameStatus === 'In Progress' &&
                                                        game.castle1 &&
                                                        game.castle2
                                                    ) {
                                                        castlesInProgress.add(game.castle1);
                                                        castlesInProgress.add(game.castle2);
                                                    }
                                                });
                                            }
                                        });
                                    }
                                });
                            }
                        }
                    });
                }

                setInProgressCastles(castlesInProgress);
            } catch (error) {
                console.error('Error fetching in-progress games:', error);
            }
        };

        const load = async () => {
            await Promise.all([fetchCastlesList(), fetchInProgressGames()]);
            setIsLoaded(true);
        };

        load();
    }, [includeDemo]);

    useEffect(() => {
        const loadHotaMeta = async () => {
            try {
                const [summary, factions] = await Promise.all([fetchHotaSummary(), fetchHotaFactions()]);
                setHotaSummary(summary);
                setHotaFactions(factions);
            } catch (error) {
                console.error('HotA Meta fetch failed:', error);
                setHotaError(true);
            } finally {
                setHotaLoaded(true);
            }
        };

        loadHotaMeta();
    }, []);

    const totals = useMemo(() => summarizeKonoplayCupTotals(castles), [castles]);

    const loadBounds = useMemo(() => {
        const gameTotals = castles
            .map((castle) => castle.total)
            .filter((total) => typeof total === 'number' && !Number.isNaN(total));
        return {
            max: gameTotals.length ? Math.max(...gameTotals) : 0,
            min: gameTotals.length ? Math.min(...gameTotals) : 0
        };
    }, [castles]);

    const getCastleLoadClass = (total) => {
        if (loadBounds.max === loadBounds.min) {
            return classes.castleLoadMedium;
        }
        if (total === loadBounds.max) {
            return classes.castleLoadHigh;
        }
        if (total === loadBounds.min) {
            return classes.castleLoadLow;
        }
        return classes.castleLoadMedium;
    };

    const getRows = () =>
        castles.map((castle, index) => {
            const castleName = castle?.name || '-';
            const castleTotal = castle?.total ?? '-';
            const castleWin = castle?.win ?? '-';
            const castleLose = castle?.lose ?? '-';
            const winRate = castle?.total > 0 ? castle.rate.toFixed(1) : '0.0';
            const showSmallSample = castle?.total > 0 && castle.total < KONOPLAY_SAMPLE_NOTE_THRESHOLD;
            const castleLoadClass = getCastleLoadClass(castle?.total);
            const hasInProgressGame = inProgressCastles.has(castleName);
            const castleImage = getCastleImage(castleName);

            return (
                <tr key={castle.id} className={index < 3 ? classes.topRank : ''}>
                    <td className={classes.rankCol}>{index + 1}</td>
                    <td className={classes.castleCol}>
                        <div className={`${classes.castleCell} ${castleLoadClass}`}>
                            {castleImage && (
                                <img
                                    src={castleImage}
                                    alt={formatCastleDisplayName(castleName, locale)}
                                    className={classes.castleThumb}
                                />
                            )}
                            <span className={classes.castleName}>
                                {formatCastleDisplayName(castleName, locale)}
                            </span>
                            {hasInProgressGame && (
                                <span className={classes.liveDot} title={t('stats.liveGameTitle')} />
                            )}
                        </div>
                    </td>
                    <td className={classes.numCol}>{castleTotal}</td>
                    <td className={`${classes.numCol} ${classes.winCol}`}>{castleWin}</td>
                    <td className={`${classes.numCol} ${classes.loseCol}`}>{castleLose}</td>
                    <td className={classes.rateCol}>
                        <span className={classes.rateValue}>{winRate}%</span>
                        {showSmallSample && (
                            <span className={classes.sampleNote} title={t('stats.sampleWinRateTitle')}>
                                {t(
                                    castleTotal === 1 ? 'stats.mapCount' : 'stats.mapCountPlural',
                                    { count: castleTotal }
                                )}
                            </span>
                        )}
                        <div className={classes.rateBar}>
                            <div
                                className={classes.rateBarFill}
                                style={{ width: `${Math.min(Number(winRate), 100)}%` }}
                            />
                        </div>
                    </td>
                </tr>
            );
        });

    const hotaMetaLink = (
        <a
            href="https://hotameta.com/"
            target="_blank"
            rel="noopener noreferrer"
            className={classes.externalLink}
        >
            hotameta.com
        </a>
    );

    return (
        <div className={classes.page}>
            <h1 className={classes.pageTitle}>{t('stats.title')}</h1>
            <p className={classes.pageSubtitle}>
                {t('stats.subtitle')}{' '}
                <Link to="/games/homm3">{t('stats.backToGames')}</Link>
            </p>

            <section className={classes.section}>
                <div className={classes.sectionHeader}>
                    <div>
                        <h2 className={classes.sectionTitle}>{t('stats.hotaTitle')}</h2>
                        <p className={classes.sectionNote}>
                            {insertLink(
                                t('stats.hotaNote', { link: LINK_PLACEHOLDER }),
                                hotaMetaLink
                            )}
                        </p>
                    </div>
                </div>

                {!hotaLoaded ? (
                    <p className={classes.loading}>{t('stats.loadingHota')}</p>
                ) : hotaError ? (
                    <p className={classes.hotaError}>{t('stats.hotaError')}</p>
                ) : (
                    <>
                        {hotaSummary && (
                            <div className={classes.summaryGrid}>
                                {hotaFactions.length > 0 && (
                                    <div className={classes.summaryCard}>
                                        <span className={classes.summaryLabel}>{t('stats.factions')}</span>
                                        <span className={classes.summaryValue}>{hotaFactions.length}</span>
                                    </div>
                                )}
                                <div className={classes.summaryCard}>
                                    <span className={classes.summaryLabel}>{t('stats.rankedMatches')}</span>
                                    <span className={classes.summaryValue}>
                                        {hotaSummary.total_matches?.toLocaleString()}
                                    </span>
                                </div>
                                <div className={classes.summaryCard}>
                                    <span className={classes.summaryLabel}>{t('stats.uniquePlayers')}</span>
                                    <span className={classes.summaryValue}>
                                        {hotaSummary.total_players?.toLocaleString()}
                                    </span>
                                </div>
                            </div>
                        )}

                        {hotaFactions.length === 0 ? (
                            <p className={classes.noData}>{t('stats.factionsUnavailable')}</p>
                        ) : (
                            <div className={classes.tableWrapper}>
                                <table className={classes.dataTable}>
                                    <thead>
                                        <tr>
                                            <th className={classes.rankCol}>{t('stats.rank')}</th>
                                            <th>{t('stats.faction')}</th>
                                            <th className={classes.numCol}>{t('stats.rankedGames')}</th>
                                            <th className={classes.numCol}>{t('stats.pickRate')}</th>
                                            <th>{t('stats.winRate')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {hotaFactions.map((faction, index) => {
                                            const mapping = HOTA_FACTIONS.find(
                                                (entry) => entry.id === faction.faction_id
                                            );
                                            const konoplayName = mapping?.konoplayName || faction.faction_name;
                                            const displayName = mapping?.name || faction.faction_name;
                                            const hotaRate = faction.winrate?.toFixed(1) ?? '0.0';
                                            const castleImage = getCastleImage(konoplayName);
                                            const label =
                                                locale === 'ru'
                                                    ? formatCastleDisplayName(konoplayName, locale)
                                                    : displayName;
                                            const aliasEn =
                                                locale === 'ru' && konoplayName !== displayName
                                                    ? displayName
                                                    : konoplayName !== displayName
                                                      ? konoplayName
                                                      : null;

                                            return (
                                                <tr
                                                    key={faction.faction_id}
                                                    className={index < 3 ? classes.topRank : ''}
                                                >
                                                    <td className={classes.rankCol}>{index + 1}</td>
                                                    <td className={classes.castleCol}>
                                                        <div className={classes.castleCell}>
                                                            {castleImage && (
                                                                <img
                                                                    src={castleImage}
                                                                    alt={label}
                                                                    className={classes.castleThumb}
                                                                />
                                                            )}
                                                            <span className={classes.castleName}>
                                                                {label}
                                                                {aliasEn && (
                                                                    <span className={classes.alias}>
                                                                        {' '}
                                                                        ({aliasEn})
                                                                    </span>
                                                                )}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className={classes.numCol}>
                                                        {faction.games?.toLocaleString()}
                                                    </td>
                                                    <td className={classes.numCol}>
                                                        {faction.pick_rate != null
                                                            ? `${faction.pick_rate.toFixed(1)}%`
                                                            : '—'}
                                                    </td>
                                                    <td className={classes.rateCol}>
                                                        <span className={classes.rateValue}>{hotaRate}%</span>
                                                        <div className={classes.rateBar}>
                                                            <div
                                                                className={classes.rateBarFill}
                                                                style={{
                                                                    width: `${Math.min(Number(hotaRate), 100)}%`
                                                                }}
                                                            />
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                )}
            </section>

            <section className={classes.section}>
                <h2 className={classes.sectionTitle}>{t('stats.konoplayTitle')}</h2>
                <p className={classes.sectionNote}>
                    {t('stats.konoplayNote')}
                    {!totals.totalsConsistent && isLoaded && totals.castleAppearances > 0 && (
                        <>
                            {' '}
                            <span className={classes.sampleNote}>
                                {t('stats.konoplayNoteUneven', {
                                    wins: totals.wins,
                                    losses: totals.losses
                                })}
                            </span>
                        </>
                    )}
                </p>

                <div className={classes.toolbar}>
                    <div className={classes.summaryGrid}>
                        <div className={classes.summaryCard}>
                            <span className={classes.summaryLabel}>{t('stats.castles')}</span>
                            <span className={classes.summaryValue}>{castles.length}</span>
                        </div>
                        <div className={classes.summaryCard}>
                            <span className={classes.summaryLabel}>{t('stats.mapGames')}</span>
                            <span className={classes.summaryValue}>{totals.mapGames}</span>
                        </div>
                        <div className={classes.summaryCard}>
                            <span className={classes.summaryLabel}>{t('stats.wins')}</span>
                            <span className={classes.summaryValue}>{totals.wins}</span>
                        </div>
                        <div className={classes.summaryCard}>
                            <span className={classes.summaryLabel}>{t('stats.losses')}</span>
                            <span className={classes.summaryValue}>{totals.losses}</span>
                        </div>
                    </div>

                    <div className={classes.legend}>
                        <span className={classes.legendItem}>
                            <span className={`${classes.legendDot} ${classes.legendDotHigh}`} />
                            {t('stats.legendMost')}
                        </span>
                        <span className={classes.legendItem}>
                            <span className={`${classes.legendDot} ${classes.legendDotMedium}`} />
                            {t('stats.legendAvg')}
                        </span>
                        <span className={classes.legendItem}>
                            <span className={`${classes.legendDot} ${classes.legendDotLow}`} />
                            {t('stats.legendLeast')}
                        </span>
                    </div>
                </div>

                {!isLoaded ? (
                    <p className={classes.loading}>{t('stats.loadingCastles')}</p>
                ) : (
                    <div className={classes.tableWrapper}>
                        <table className={classes.dataTable}>
                            <thead>
                                <tr>
                                    <th className={classes.rankCol}>{t('stats.rank')}</th>
                                    <th>{t('stats.castle')}</th>
                                    <th className={classes.numCol}>{t('stats.maps')}</th>
                                    <th className={classes.numCol}>{t('stats.wins')}</th>
                                    <th className={classes.numCol}>{t('stats.losses')}</th>
                                    <th>{t('stats.winRate')}</th>
                                </tr>
                            </thead>
                            <tbody>{getRows()}</tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
};

export default Heroes3Stats;

import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
    SITE_STARS_MAX,
    SITE_STARS_MIN,
    SITE_STARS_TOP50_MIN,
    applySiteStarsFromRank,
    calculateStarsFromRating,
    getAvatar,
    getKonoplayLatestRating
} from '../../api/api';
import {
    deriveHotaPlayerSummary,
    fetchHotaLeaderboard,
    fetchHotaPlayerByLobbyNickname,
    getHotaPlayerUrl
} from '../../api/hotaMeta';
import AuthContext from '../../store/auth-context';
import { useIncludeDemoContent } from '../../context/demo-view-mode-context';
import { isDemoPlayerName } from '../../utils/tournamentDemo';
import LiveAudienceEmptyState from '../LiveAudience/LiveAudienceEmptyState';
import StarsComponent from '../Stars/Stars';
import CountryFlag from '../Country/CountryFlag';
import { resolveCountryCode } from '../../utils/country';
import { buildPlayerProfilePath } from '../../utils/playerProfilePath';
import AuthProviderIcon from '../Auth/AuthProviderIcon';
import { resolveAuthProvider } from '../../utils/authProvider';
import { fetchSeasons } from '../../api/seasons';
import { fetchSeasonCupStandings } from '../../api/seasonCupPoints';
import { SEASON_FINALS_QUALIFY_COUNT } from '../../utils/seasonCupPoints';
import { suggestSeasonId } from '../../utils/seasonData';
import classes from './Leaderboard.module.css';

const HOTA_FETCH_LIMIT = 500;
const LEADERBOARD_VIEWS = Object.freeze({
    RATING: 'rating',
    SEASON: 'season'
});
const TOP_TABLE_COUNT = 50;

const buildKonoplayIndex = (usersData) => {
    const byNickname = {};

    Object.entries(usersData || {}).forEach(([id, user]) => {
        if (!user?.enteredNickname) {
            return;
        }

        byNickname[user.enteredNickname.toLowerCase()] = {
            id,
            enteredNickname: user.enteredNickname,
            countryCode: resolveCountryCode(user),
            authProvider: resolveAuthProvider(user),
            stars: user.stars,
            ratings: user.ratings,
            games: user.gamesPlayed?.heroes3?.total ?? 0,
            previousRank: user.previousRank || null,
            previousRankTimestamp: user.previousRankTimestamp || null
        };
    });

    return byNickname;
};

const buildKonoplayLeaderboard = (usersData) =>
    Object.entries(usersData || {})
        .map(([id, user]) => {
            const ratings = getKonoplayLatestRating(user);
            const games = user.gamesPlayed?.heroes3?.total ?? 0;

            return {
                id,
                enteredNickname: user.enteredNickname,
                countryCode: resolveCountryCode(user),
                ratings,
                games,
                stars: user.stars,
                previousRank: user.previousRank || null,
                previousRankTimestamp: user.previousRankTimestamp || null
            };
        })
        .filter((player) => player.enteredNickname && player.ratings > 0)
        .sort((a, b) => b.ratings - a.ratings);

const applyKonoplayStars = (players) => {
    if (!players.length) {
        return [];
    }

    const highestRating = players[0].ratings;
    const lowestRating = Math.min(...players.filter((player) => player.ratings > 0).map((player) => player.ratings));

    return players.map((player) => ({
        ...player,
        stars: player.stars || calculateStarsFromRating(player.ratings, highestRating, lowestRating)
    }));
};

const enrichHotaLeaderboard = (hotaEntries, konoplayByNickname) =>
    hotaEntries.map((entry, index) => {
        const siteUser = konoplayByNickname[entry.username?.toLowerCase()] || null;

        return {
            rank: index + 1,
            rankLabel: String(index + 1),
            playerId: entry.player_id,
            username: entry.username,
            rating: entry.current_rating,
            peakRating: entry.peak_rating,
            games: entry.games,
            wins: entry.wins,
            winrate: entry.winrate,
            mainFaction: entry.main_faction_name,
            siteUserId: siteUser?.id || null,
            countryCode: siteUser?.countryCode || null,
            authProvider: siteUser?.authProvider || null,
            isRegistered: Boolean(siteUser)
        };
    });

const buildOffLeaderboardRegisteredPlayers = async (konoplayByNickname, hotaUsernames) => {
    const missingSiteUsers = Object.values(konoplayByNickname).filter(
        (siteUser) => !hotaUsernames.has(siteUser.enteredNickname.toLowerCase())
    );

    const resolved = await Promise.all(
        missingSiteUsers.map(async (siteUser) => {
            try {
                const result = await fetchHotaPlayerByLobbyNickname(siteUser.enteredNickname);
                if (result.status !== 'ok') {
                    return null;
                }

                const summary = deriveHotaPlayerSummary(result.profile);

                return {
                    rank: null,
                    rankLabel: `${HOTA_FETCH_LIMIT}+`,
                    playerId: result.playerId,
                    username: result.username,
                    rating: summary?.rating ?? null,
                    peakRating: summary?.peakRating ?? null,
                    games: summary?.totalGames ?? 0,
                    wins: summary?.wins ?? null,
                    winrate: summary?.winRate ?? null,
                    mainFaction: null,
                    siteUserId: siteUser.id,
                    countryCode: siteUser.countryCode || null,
                    authProvider: siteUser.authProvider || null,
                    isRegistered: true
                };
            } catch (error) {
                console.error(`Failed to resolve HotA profile for ${siteUser.enteredNickname}:`, error);
                return null;
            }
        })
    );

    return resolved.filter(Boolean);
};

const buildRegisteredBottomPlayers = (hotaPlayers, offLeaderboardPlayers) => {
    const fromLeaderboard = hotaPlayers.filter((player) => player.isRegistered && player.rank > TOP_TABLE_COUNT);

    const combined = [...fromLeaderboard, ...offLeaderboardPlayers];

    return combined.sort((a, b) => {
        if (a.rank != null && b.rank != null) {
            return a.rank - b.rank;
        }
        if (a.rank != null) {
            return -1;
        }
        if (b.rank != null) {
            return 1;
        }
        return (b.rating || 0) - (a.rating || 0);
    });
};

const Leaderboard = () => {
    const authCtx = useContext(AuthContext);
    const includeDemo = useIncludeDemoContent();
    const [hotaPlayers, setHotaPlayers] = useState([]);
    const [registeredBottomPlayers, setRegisteredBottomPlayers] = useState([]);
    const [konoplayPlayers, setKonoplayPlayers] = useState([]);
    const [avatars, setAvatars] = useState({});
    const [lastRankSnapshot, setLastRankSnapshot] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [usingHota, setUsingHota] = useState(true);
    const [leaderboardView, setLeaderboardView] = useState(LEADERBOARD_VIEWS.RATING);
    const [seasonOptions, setSeasonOptions] = useState([]);
    const [selectedSeasonId, setSelectedSeasonId] = useState('');
    const [seasonStandings, setSeasonStandings] = useState([]);
    const [seasonLoading, setSeasonLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;
        fetchSeasons()
            .then((seasons) => {
                if (cancelled) {
                    return;
                }
                setSeasonOptions(seasons);
                setSelectedSeasonId((current) => {
                    if (current) {
                        return current;
                    }
                    if (!seasons.length) {
                        return '';
                    }
                    const suggested = suggestSeasonId();
                    const match = seasons.find((season) => season.id === suggested);
                    return match ? match.id : seasons[0].id;
                });
            })
            .catch((error) => {
                console.error('Failed to load seasons for leaderboard:', error);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        const loadLeaderboard = async () => {
            setLoading(true);
            setLoadError('');

            try {
                const usersResponse = await fetch(`${FIREBASE_DATABASE_URL}/users.json`);
                const usersData = usersResponse.ok ? await usersResponse.json() : {};
                const konoplayByNickname = buildKonoplayIndex(usersData);
                setKonoplayPlayers(buildKonoplayLeaderboard(usersData));

                try {
                    const metaResponse = await fetch(`${FIREBASE_DATABASE_URL}/meta/lastRankSnapshot.json`);
                    if (metaResponse.ok) {
                        const metaData = await metaResponse.json();
                        setLastRankSnapshot(metaData);
                    }
                } catch (error) {
                    console.error('Error fetching last rank snapshot:', error);
                }

                try {
                    const hotaEntries = await fetchHotaLeaderboard({ limit: HOTA_FETCH_LIMIT });
                    const enrichedHotaPlayers = enrichHotaLeaderboard(hotaEntries, konoplayByNickname);
                    const hotaWithSiteStars = applySiteStarsFromRank(enrichedHotaPlayers);
                    const hotaUsernames = new Set(
                        hotaEntries.map((entry) => entry.username?.toLowerCase()).filter(Boolean)
                    );
                    const offLeaderboardPlayers = (
                        await buildOffLeaderboardRegisteredPlayers(konoplayByNickname, hotaUsernames)
                    ).map((player) => ({
                        ...player,
                        siteStars: SITE_STARS_MIN
                    }));

                    setHotaPlayers(hotaWithSiteStars);
                    setRegisteredBottomPlayers(buildRegisteredBottomPlayers(hotaWithSiteStars, offLeaderboardPlayers));
                    setUsingHota(true);

                    const avatarTargets = [...hotaWithSiteStars, ...offLeaderboardPlayers]
                        .filter((player) => player.siteUserId)
                        .reduce((unique, player) => {
                            if (!unique.some((entry) => entry.siteUserId === player.siteUserId)) {
                                unique.push(player);
                            }
                            return unique;
                        }, [])
                        .slice(0, 40);

                    const avatarResults = await Promise.all(
                        avatarTargets.map(async (player) => {
                            try {
                                const avatar = await getAvatar(player.siteUserId);
                                return { id: player.siteUserId, avatar };
                            } catch (error) {
                                console.error(`Error fetching avatar for ${player.username}:`, error);
                                return { id: player.siteUserId, avatar: null };
                            }
                        })
                    );

                    const avatarMap = {};
                    avatarResults.forEach(({ id, avatar }) => {
                        avatarMap[id] = avatar;
                    });
                    setAvatars(avatarMap);
                } catch (error) {
                    console.error('HotA leaderboard failed, using Konoplay fallback:', error);
                    setUsingHota(false);
                    setHotaPlayers([]);
                    setRegisteredBottomPlayers([]);

                    const fallbackPlayers = buildKonoplayLeaderboard(usersData);
                    const playersWithStars = applyKonoplayStars(fallbackPlayers);
                    setKonoplayPlayers(playersWithStars);

                    const avatarResults = await Promise.all(
                        playersWithStars.slice(0, 10).map(async (player) => {
                            try {
                                const avatar = await getAvatar(player.id);
                                return { id: player.id, avatar };
                            } catch (error) {
                                return { id: player.id, avatar: null };
                            }
                        })
                    );

                    const avatarMap = {};
                    avatarResults.forEach(({ id, avatar }) => {
                        avatarMap[id] = avatar;
                    });
                    setAvatars(avatarMap);
                }
            } catch (error) {
                console.error(error);
                setLoadError('Unable to load leaderboard data right now.');
            } finally {
                setLoading(false);
            }
        };

        loadLeaderboard();
    }, []);

    const withoutDemoPlayers = useCallback(
        (players) =>
            includeDemo
                ? players
                : players.filter((player) => !isDemoPlayerName(player.username || player.enteredNickname)),
        [includeDemo]
    );

    useEffect(() => {
        if (leaderboardView !== LEADERBOARD_VIEWS.SEASON || !selectedSeasonId) {
            return undefined;
        }

        let cancelled = false;
        setSeasonLoading(true);
        fetchSeasonCupStandings(selectedSeasonId)
            .then((rows) => {
                if (!cancelled) {
                    setSeasonStandings(withoutDemoPlayers(rows.map((row) => ({ ...row, username: row.nickname }))));
                }
            })
            .catch((error) => {
                console.error('Failed to load season cup standings:', error);
                if (!cancelled) {
                    setSeasonStandings([]);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setSeasonLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [leaderboardView, selectedSeasonId, withoutDemoPlayers]);

    const displayPlayers = useMemo(() => {
        if (usingHota) {
            return withoutDemoPlayers(hotaPlayers);
        }

        const playersWithStars = applyKonoplayStars(konoplayPlayers);

        return withoutDemoPlayers(
            playersWithStars.map((player, index) => ({
                rank: index + 1,
                playerId: null,
                username: player.enteredNickname,
                rating: player.ratings,
                peakRating: null,
                games: player.games,
                wins: null,
                winrate: null,
                mainFaction: null,
                siteUserId: player.id,
                countryCode: player.countryCode,
                siteStars: player.stars,
                previousRank: player.previousRank
            }))
        );
    }, [withoutDemoPlayers, usingHota, hotaPlayers, konoplayPlayers]);

    const visibleRegisteredBottomPlayers = useMemo(
        () => withoutDemoPlayers(registeredBottomPlayers),
        [withoutDemoPlayers, registeredBottomPlayers]
    );

    const syncSiteStarsToProfiles = async () => {
        const registeredPlayers = [...hotaPlayers, ...registeredBottomPlayers].reduce((unique, player) => {
            if (!player.siteUserId || player.siteStars == null) {
                return unique;
            }

            if (!unique.some((entry) => entry.siteUserId === player.siteUserId)) {
                unique.push(player);
            }

            return unique;
        }, []);

        if (!registeredPlayers.length) {
            alert('No registered players with site stars to sync.');
            return;
        }

        const sourceLabel = usingHota ? 'HotA rating scale' : 'Konoplay cup rating scale';
        const confirmSync = window.confirm(
            `Sync site stars to ${registeredPlayers.length} registered profiles?\n\nScale: ${SITE_STARS_MIN}–${SITE_STARS_MAX} stars (${sourceLabel}).`
        );

        if (!confirmSync) {
            return;
        }

        try {
            let successCount = 0;
            let errorCount = 0;

            for (const player of registeredPlayers) {
                try {
                    const userResponse = await fetch(`${FIREBASE_DATABASE_URL}/users/${player.siteUserId}.json`, {
                        method: 'PATCH',
                        body: JSON.stringify({ stars: player.siteStars }),
                        headers: { 'Content-Type': 'application/json' }
                    });

                    if (userResponse.ok) {
                        successCount++;
                    } else {
                        errorCount++;
                    }
                } catch (error) {
                    console.error(`Error syncing stars for ${player.username}:`, error);
                    errorCount++;
                }
            }

            alert(`Site stars sync complete!\n\nSuccessful: ${successCount}\nErrors: ${errorCount}`);
        } catch (error) {
            console.error('Error during site stars sync:', error);
            alert('Error syncing site stars: ' + error.message);
        }
    };

    const snapshotCurrentRanks = async () => {
        const confirmSnapshot = window.confirm(
            'Snapshot current Konoplay site rankings?\n\nThis saves each registered player rank for cup comparisons. HotA ranked order is unchanged.'
        );

        if (!confirmSnapshot) {
            return;
        }

        const timestamp = new Date().toISOString();

        try {
            let successCount = 0;
            let errorCount = 0;

            for (let i = 0; i < konoplayPlayers.length; i++) {
                const player = konoplayPlayers[i];
                const currentRank = i + 1;

                try {
                    const userResponse = await fetch(`${FIREBASE_DATABASE_URL}/users/${player.id}.json`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                            previousRank: currentRank,
                            previousRankTimestamp: timestamp
                        }),
                        headers: { 'Content-Type': 'application/json' }
                    });

                    if (userResponse.ok) {
                        successCount++;
                    } else {
                        errorCount++;
                    }
                } catch (error) {
                    console.error(`Error saving rank snapshot for ${player.enteredNickname}:`, error);
                    errorCount++;
                }
            }

            await fetch(`${FIREBASE_DATABASE_URL}/meta/lastRankSnapshot.json`, {
                method: 'PUT',
                body: JSON.stringify(timestamp),
                headers: { 'Content-Type': 'application/json' }
            });

            setLastRankSnapshot(timestamp);
            setKonoplayPlayers(
                konoplayPlayers.map((player, index) => ({
                    ...player,
                    previousRank: index + 1,
                    previousRankTimestamp: timestamp
                }))
            );

            alert(`Konoplay rank snapshot complete!\n\nSuccessful: ${successCount}\nErrors: ${errorCount}`);
        } catch (error) {
            console.error('Error during rank snapshot:', error);
            alert('Error snapshotting ranks: ' + error.message);
        }
    };

    const getRankClass = (rank) => {
        if (rank === 1) {
            return classes.gold;
        }
        if (rank === 2) {
            return classes.silver;
        }
        if (rank === 3) {
            return classes.bronze;
        }
        return '';
    };

    const formatRankLabel = (player) => player.rankLabel || (player.rank != null ? String(player.rank) : '—');

    const isCurrentUserRow = (player) =>
        authCtx.userNickName && player.username?.toLowerCase() === authCtx.userNickName.toLowerCase();

    const renderDataRow = (player, { highlightCurrent = true } = {}) => {
        const rowClass = [
            player.rank != null && player.rank <= 3 ? getRankClass(player.rank) : '',
            highlightCurrent && isCurrentUserRow(player) ? classes.currentPlayerRow : ''
        ]
            .filter(Boolean)
            .join(' ');

        return (
            <tr
                key={`${player.username}-${player.rankLabel || player.rank || 'off'}`}
                className={rowClass || undefined}
            >
                <td className={`${classes.rankCol} ${classes.mobileHide}`}>{formatRankLabel(player)}</td>
                <td className={`${classes.colPlayer} ${classes.mobileHide}`}>{renderPlayerLink(player)}</td>
                <td className={classes.colRating}>
                    <div className={classes.mobileRatingCell}>
                        <div className={classes.mobilePlayerName}>{renderPlayerLink(player)}</div>
                        <div className={classes.mobileRatingValue}>{player.rating ?? '—'}</div>
                    </div>
                </td>
                <td className={`${classes.mobileHide} ${classes.colGames}`}>{player.games ?? '—'}</td>
                {usingHota && (
                    <td className={`${classes.mobileHide} ${classes.colWinRate}`}>
                        {player.winrate != null ? `${player.winrate}%` : '—'}
                    </td>
                )}
                {usingHota && (
                    <td className={`${classes.mobileHide} ${classes.colPeak}`}>{player.peakRating ?? '—'}</td>
                )}
                {!usingHota && (
                    <td className={classes.mobileHide}>{getRankChangeIndicator(player.rank, player.previousRank)}</td>
                )}
                <td className={classes.colStars}>
                    <StarsComponent stars={player.siteStars ?? SITE_STARS_MIN} />
                </td>
            </tr>
        );
    };

    const getRankChangeIndicator = (currentRank, previousRank) => {
        if (!previousRank) {
            return <span className={classes.rankChangeNeutral}>—</span>;
        }

        const rankChange = previousRank - currentRank;

        if (rankChange > 0) {
            return <span className={`${classes.rankChange} ${classes.rankUp}`}>↑ {rankChange}</span>;
        }
        if (rankChange < 0) {
            return <span className={`${classes.rankChange} ${classes.rankDown}`}>↓ {Math.abs(rankChange)}</span>;
        }
        return <span className={`${classes.rankChange} ${classes.rankSame}`}>→</span>;
    };

    const formatTimestamp = (timestamp) => {
        if (!timestamp) {
            return 'Never';
        }

        const date = new Date(timestamp);
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const renderPlayerLink = (player) => {
        if (player.siteUserId) {
            return (
                <div className={classes.playerLinkRow}>
                    <NavLink
                        to={buildPlayerProfilePath({
                            id: player.siteUserId,
                            enteredNickname: player.username
                        })}
                        className={classes.playerLink}
                    >
                        <CountryFlag code={player.countryCode} />
                        {avatars[player.siteUserId] && (
                            <img
                                src={avatars[player.siteUserId]}
                                alt={player.username}
                                className={`${classes.playerAvatar} ${player.rank <= 3 ? classes.playerAvatarTop : ''}`}
                            />
                        )}
                        {player.username}
                    </NavLink>
                    <AuthProviderIcon provider={player.authProvider} size={14} />
                </div>
            );
        }

        if (player.playerId) {
            return (
                <a
                    href={getHotaPlayerUrl(player.playerId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={classes.playerLink}
                >
                    {player.username}
                </a>
            );
        }

        return player.username;
    };

    const normalizedSearchTerm = searchTerm.trim().toLowerCase();
    const matchedPlayerIndex = normalizedSearchTerm
        ? displayPlayers.findIndex((player) => (player.username || '').toLowerCase().includes(normalizedSearchTerm))
        : -1;
    const hasSearchTerm = normalizedSearchTerm.length > 0;
    const matchedPlayer = matchedPlayerIndex >= 0 ? displayPlayers[matchedPlayerIndex] : null;
    const contextStartIndex = matchedPlayerIndex >= 0 ? Math.max(0, matchedPlayerIndex - 4) : 0;
    const contextEndIndex = matchedPlayerIndex >= 0 ? Math.min(displayPlayers.length - 1, matchedPlayerIndex + 5) : -1;
    const searchContextPlayers =
        matchedPlayerIndex >= 0 ? displayPlayers.slice(contextStartIndex, contextEndIndex + 1) : [];

    const topRows = usingHota
        ? displayPlayers.filter((player) => player.rank <= TOP_TABLE_COUNT)
        : displayPlayers.slice(0, 10);

    const nicknameToSiteUser = useMemo(() => {
        const map = {};
        konoplayPlayers.forEach((player) => {
            if (player.enteredNickname) {
                map[player.enteredNickname.toLowerCase()] = player;
            }
        });
        return map;
    }, [konoplayPlayers]);

    const selectedSeasonName = seasonOptions.find((season) => season.id === selectedSeasonId)?.name || selectedSeasonId;

    const renderSeasonPlayerCell = (row) => {
        const siteUser = nicknameToSiteUser[row.nickname?.toLowerCase()];
        if (!siteUser) {
            return row.nickname;
        }
        return (
            <NavLink
                to={buildPlayerProfilePath({
                    id: siteUser.id,
                    enteredNickname: siteUser.enteredNickname || row.nickname
                })}
                className={classes.playerLink}
            >
                <CountryFlag code={siteUser.countryCode} />
                {avatars[siteUser.id] && (
                    <img src={avatars[siteUser.id]} alt={row.nickname} className={classes.playerAvatar} />
                )}
                {row.nickname}
            </NavLink>
        );
    };

    const formatMedals = (medals) => {
        const gold = medals?.gold ?? 0;
        const silver = medals?.silver ?? 0;
        const bronze = medals?.bronze ?? 0;
        if (!gold && !silver && !bronze) {
            return '—';
        }
        return `${gold > 0 ? `🥇${gold} ` : ''}${silver > 0 ? `🥈${silver} ` : ''}${bronze > 0 ? `🥉${bronze}` : ''}`.trim();
    };

    return (
        <div className={`${classes.leaderboard} data-page`}>
            <h2 className={classes.pageTitle}>Leaderboard</h2>
            <p className={classes.pageSubtitle}>
                {leaderboardView === LEADERBOARD_VIEWS.SEASON
                    ? 'Season Standings (Cup Points) — Fast Cups in a season feed the Road to Championship.'
                    : usingHota
                      ? `Top ${TOP_TABLE_COUNT} HotA ranked players, plus registered Konoplay members below with their real global rank.`
                      : 'Konoplay cup ratings — HotA Meta unavailable, showing site fallback.'}
            </p>
            <div className={classes.viewToggle} role="tablist" aria-label="Leaderboard view">
                <button
                    type="button"
                    role="tab"
                    aria-selected={leaderboardView === LEADERBOARD_VIEWS.RATING}
                    className={
                        leaderboardView === LEADERBOARD_VIEWS.RATING ? classes.viewToggleActive : classes.viewToggleBtn
                    }
                    onClick={() => setLeaderboardView(LEADERBOARD_VIEWS.RATING)}
                >
                    ELO / rating
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={leaderboardView === LEADERBOARD_VIEWS.SEASON}
                    className={
                        leaderboardView === LEADERBOARD_VIEWS.SEASON ? classes.viewToggleActive : classes.viewToggleBtn
                    }
                    onClick={() => setLeaderboardView(LEADERBOARD_VIEWS.SEASON)}
                >
                    Season cup points
                </button>
            </div>
            {leaderboardView === LEADERBOARD_VIEWS.SEASON ? (
                <div className={classes.seasonToolbar}>
                    <label className={classes.seasonSelectLabel} htmlFor="leaderboardSeasonSelect">
                        Season
                        <select
                            id="leaderboardSeasonSelect"
                            value={selectedSeasonId}
                            onChange={(event) => setSelectedSeasonId(event.target.value)}
                        >
                            {!seasonOptions.length ? <option value="">No seasons yet</option> : null}
                            {seasonOptions.map((season) => (
                                <option key={season.id} value={season.id}>
                                    {season.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <span className={classes.qualifyBadge}>
                        Top {SEASON_FINALS_QUALIFY_COUNT} qualify for Season Finals
                    </span>
                </div>
            ) : null}
            {usingHota && leaderboardView === LEADERBOARD_VIEWS.RATING && (
                <div className={classes.sourceBadge}>Ranked by HotA Meta</div>
            )}

            {leaderboardView === LEADERBOARD_VIEWS.RATING ? (
                <div className={classes.starsLegend}>
                    <StarsComponent stars={SITE_STARS_MAX} />
                    <div className={classes.starsLegendText}>
                        <strong>Site stars</strong> —{' '}
                        {`Konoplay skill tier (${SITE_STARS_MIN}–${SITE_STARS_MAX} scale). Top 50 earns ${SITE_STARS_TOP50_MIN}–${SITE_STARS_MAX} stars by rank${usingHota ? ' on HotA Meta' : ', based on cup ratings'}.`}
                    </div>
                </div>
            ) : null}

            {leaderboardView === LEADERBOARD_VIEWS.RATING ? (
                <div className={classes.toolbar}>
                    {authCtx.isAdmin && (
                        <div className={classes.toolbarActions}>
                            <button type="button" className={classes.btnSecondary} onClick={syncSiteStarsToProfiles}>
                                Sync site stars to profiles
                            </button>
                            <button type="button" className={classes.btnSecondary} onClick={snapshotCurrentRanks}>
                                Snapshot Konoplay ranks
                            </button>
                        </div>
                    )}
                    <div className={classes.metaText}>
                        Last Konoplay rank snapshot: <strong>{formatTimestamp(lastRankSnapshot)}</strong>
                    </div>
                </div>
            ) : null}

            {leaderboardView === LEADERBOARD_VIEWS.RATING ? (
                <div className={classes.searchWrapper}>
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder="Search player by nickname..."
                        className={classes.searchInput}
                    />
                    {hasSearchTerm && !matchedPlayer && (
                        <div className={classes.searchHint}>No player found for "{searchTerm.trim()}"</div>
                    )}
                </div>
            ) : null}

            {loading && leaderboardView === LEADERBOARD_VIEWS.RATING && (
                <p className={classes.loading}>Loading leaderboard...</p>
            )}
            {loadError && <p className={classes.loadError}>{loadError}</p>}

            {leaderboardView === LEADERBOARD_VIEWS.RATING && hasSearchTerm && matchedPlayer && (
                <div className={classes.searchResultCard}>
                    <div className={classes.searchResultTitle}>
                        Found: {matchedPlayer.username} (Rank #{formatRankLabel(matchedPlayer)})
                    </div>
                    <div className={classes.searchResultSubtitle}>4 above and 5 below by rating</div>

                    <table className={classes.searchTable}>
                        <thead>
                            <tr>
                                <th className={classes.mobileHide}>Rank</th>
                                <th className={classes.mobileHide}>Player</th>
                                <th>Rating</th>
                                <th className={classes.mobileHide}>Games</th>
                                {usingHota && <th className={classes.mobileHide}>Win rate</th>}
                                {!usingHota && <th className={classes.mobileHide}>Change</th>}
                                <th>Site stars</th>
                            </tr>
                        </thead>
                        <tbody>
                            {searchContextPlayers.map((player, index) => {
                                const globalIndex = contextStartIndex + index;
                                const isCurrentPlayer = globalIndex === matchedPlayerIndex;

                                return (
                                    <tr
                                        key={`${player.username}-${globalIndex}`}
                                        className={isCurrentPlayer ? classes.currentPlayerRow : ''}
                                    >
                                        <td className={classes.mobileHide}>{formatRankLabel(player)}</td>
                                        <td className={`${classes.mobileHide} ${classes.colPlayer}`}>
                                            {renderPlayerLink(player)}
                                        </td>
                                        <td className={classes.colRating}>
                                            <div className={classes.mobileRatingCell}>
                                                <div className={classes.mobilePlayerName}>
                                                    {renderPlayerLink(player)}
                                                </div>
                                                <div className={classes.mobileRatingValue}>{player.rating}</div>
                                            </div>
                                        </td>
                                        <td className={classes.mobileHide}>{player.games}</td>
                                        {usingHota && (
                                            <td className={classes.mobileHide}>
                                                {player.winrate != null ? `${player.winrate}%` : '—'}
                                            </td>
                                        )}
                                        {!usingHota && (
                                            <td className={classes.mobileHide}>
                                                {getRankChangeIndicator(globalIndex + 1, player.previousRank)}
                                            </td>
                                        )}
                                        <td className={classes.colStars}>
                                            <StarsComponent stars={player.siteStars ?? SITE_STARS_MIN} />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {leaderboardView === LEADERBOARD_VIEWS.SEASON && (
                <>
                    {seasonLoading ? <p className={classes.loading}>Loading season standings…</p> : null}
                    {!seasonLoading && (
                        <>
                            <div className={classes.sectionHeader}>
                                <h3 className={classes.sectionTitle}>{selectedSeasonName || 'Season'} — cup points</h3>
                            </div>
                            <table className={classes.dataTable}>
                                <thead>
                                    <tr>
                                        <th>#</th>
                                        <th>Player</th>
                                        <th>Points</th>
                                        <th className={classes.mobileHide}>Cups</th>
                                        <th className={classes.mobileHide}>Medals</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {seasonStandings.map((row, index) => (
                                        <tr
                                            key={row.entryKey || row.nickname}
                                            className={[
                                                index < SEASON_FINALS_QUALIFY_COUNT ? classes.qualifyRow : '',
                                                index === SEASON_FINALS_QUALIFY_COUNT ? classes.seasonCutoffRow : ''
                                            ]
                                                .filter(Boolean)
                                                .join(' ')}
                                        >
                                            <td>{row.rank ?? index + 1}</td>
                                            <td>{renderSeasonPlayerCell(row)}</td>
                                            <td>{row.totalPoints ?? 0}</td>
                                            <td className={classes.mobileHide}>{row.cupsPlayed ?? 0}</td>
                                            <td className={classes.mobileHide}>{formatMedals(row.medals)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {seasonStandings.length === 0 ? <LiveAudienceEmptyState variant="leaderboard" /> : null}
                        </>
                    )}
                </>
            )}

            {leaderboardView === LEADERBOARD_VIEWS.RATING && !loading && !loadError && (
                <>
                    <div className={classes.sectionHeader}>
                        <h3 className={classes.sectionTitle}>Top {usingHota ? TOP_TABLE_COUNT : 10}</h3>
                        {usingHota && (
                            <p className={classes.sectionNote}>
                                Rankings #{1}–#{TOP_TABLE_COUNT} from HotA Meta (of {HOTA_FETCH_LIMIT} fetched).
                            </p>
                        )}
                    </div>

                    <table className={classes.dataTable}>
                        <thead>
                            <tr>
                                <th className={classes.mobileHide}>#</th>
                                <th className={`${classes.colPlayer} ${classes.mobileHide}`}>Player</th>
                                <th className={classes.colRating}>Rating</th>
                                <th className={classes.mobileHide}>Games</th>
                                {usingHota && <th className={classes.mobileHide}>Win rate</th>}
                                {usingHota && <th className={classes.mobileHide}>Peak</th>}
                                {!usingHota && <th className={classes.mobileHide}>Change</th>}
                                <th className={classes.colStars}>
                                    Site stars
                                    <span className={`${classes.columnHint} ${classes.mobileHide}`}>
                                        {' '}
                                        (max {SITE_STARS_MAX})
                                    </span>
                                </th>
                            </tr>
                        </thead>
                        <tbody>{topRows.map((player) => renderDataRow(player))}</tbody>
                    </table>

                    {!loading && !loadError && topRows.length === 0 ? (
                        <LiveAudienceEmptyState variant="leaderboard" />
                    ) : null}

                    {usingHota && visibleRegisteredBottomPlayers.length > 0 && (
                        <section className={classes.bottomSection}>
                            <div className={classes.sectionHeader}>
                                <h3 className={classes.sectionTitle}>Registered Konoplay players</h3>
                                <p className={classes.sectionNote}>
                                    Site members outside the top {TOP_TABLE_COUNT}. Rank is their real HotA position —
                                    climb the ladder and check back after ranked games.
                                </p>
                            </div>

                            <table className={classes.dataTable}>
                                <thead>
                                    <tr>
                                        <th className={classes.mobileHide}>#</th>
                                        <th className={`${classes.colPlayer} ${classes.mobileHide}`}>Player</th>
                                        <th className={classes.colRating}>Rating</th>
                                        <th className={classes.mobileHide}>Games</th>
                                        <th className={classes.mobileHide}>Win rate</th>
                                        <th className={classes.mobileHide}>Peak</th>
                                        <th className={classes.colStars}>
                                            Site stars
                                            <span className={`${classes.columnHint} ${classes.mobileHide}`}>
                                                {' '}
                                                (max {SITE_STARS_MAX})
                                            </span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>{visibleRegisteredBottomPlayers.map((player) => renderDataRow(player))}</tbody>
                            </table>
                        </section>
                    )}
                </>
            )}
        </div>
    );
};

export default Leaderboard;

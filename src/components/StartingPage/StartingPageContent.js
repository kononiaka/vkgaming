import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useIncludeDemoContent } from '../../context/demo-view-mode-context';
import { isDemoBracketMatch, isDemoTournament } from '../../utils/tournamentDemo';
import MatchCenterHomeIdle from './MatchCenterHomeIdle';
import { Link } from 'react-router-dom';

import castleImg from '../../image/castles/castle.jpeg';
import rampartImg from '../../image/castles/rampart.jpeg';
import towerImg from '../../image/castles/tower.jpeg';
import infernoImg from '../../image/castles/inferno.jpeg';
import necropolisImg from '../../image/castles/necropolis.jpeg';
import dungeonImg from '../../image/castles/dungeon.jpeg';
import strongholdImg from '../../image/castles/stronghold.jpeg';
import fortressImg from '../../image/castles/fortress.jpeg';
import confluxImg from '../../image/castles/conflux.jpeg';
import coveImg from '../../image/castles/cove.jpeg';
import factoryImg from '../../image/castles/factory.jpeg';
import kronverkImg from '../../image/castles/kronverk.jpeg';
import MatchAnnouncementCard from '../MatchAnnouncement/MatchAnnouncementCard';
import HomeOpenCups from './HomeOpenCups';
import GazetteHomeDigest from './GazetteHomeDigest';
import { pickHomeOpenCups } from '../../utils/homeOpenCups';
import PrizePoolPanel from '../PrizePoolPanel/PrizePoolPanel';
import { buildCountryLookup, lookupCountryCode } from '../../utils/country';
import { isPublicTournament } from '../../utils/tournamentVisibility';
import { buildMatchStageLabel, resolveLeagueRound } from '../../utils/matchFixtureLabels';
import { getMatchCenterLink } from '../../utils/matchCenterRoute';
import { getTournamentMatchLink } from '../../utils/tournamentBracketNavigation';
import { getHeadToHeadPrediction } from '../../utils/matchPredictions';
import { hotaWinProbPairKey } from '../../utils/hotaWinProb';
import { useHotaWinProbs } from '../../hooks/useHotaWinProbs';
import {
    isGameSessionActive,
    isPairOnAir,
    hasScheduledAt,
    resolvePlayerTwitchLogin,
    resolvePlayerYoutubeUrl
} from '../../utils/matchCenterData';
import { fetchTwitchLiveLogins } from '../../api/twitchStreams';
import { pickMatchStreamLogin } from '../../utils/twitchUtils';
import { pickNextRegistrationCup } from '../../utils/matchCenterNextCup';
import MatchCenterNextCupPromo from './MatchCenterNextCupPromo';
import { getTournamentEntryStars } from '../../utils/playerStars';
import { extractTwitchLogin } from '../../utils/twitchUtils';
import { normalizeSocialUrl } from '../../utils/publicLinks';
import HomeHeroCtas from './HomeHeroCtas';
import PartnersAndStreamers from './PartnersAndStreamers';
import { useLocale } from '../../i18n/locale-context';
import AuthContext from '../../store/auth-context';
import MyUpcomingMatchesSection from '../MyUpcomingMatches/MyUpcomingMatchesSection';
import { fetchMyUpcomingMatches } from '../../utils/myUpcomingMatches';
import classes from './StartingPageContent.module.css';

const MATCH_CENTER_PREVIEW_LIMIT = 5;

const StartingPageContent = () => {
    const { t } = useLocale();
    const authCtx = useContext(AuthContext);
    const includeDemo = useIncludeDemoContent();
    const [liveGames, setLiveGames] = useState([]);
    const [upcomingMatches, setUpcomingMatches] = useState([]);
    const [myUpcomingMatches, setMyUpcomingMatches] = useState([]);
    const [myTournamentsById, setMyTournamentsById] = useState({});
    const [myMatchesRefreshKey, setMyMatchesRefreshKey] = useState(0);
    const [nextRegistrationCup, setNextRegistrationCup] = useState(null);
    const [homeOpenCups, setHomeOpenCups] = useState([]);
    const [liveLogins, setLiveLogins] = useState(() => new Set());
    const parseNumericValue = (value) => {
        if (typeof value === 'string' && value.includes(',')) {
            return Number(value.split(',').at(-1).trim()) || 0;
        }
        return Number(value) || 0;
    };

    const getCastleImage = (castleName) => {
        const normalizedName = String(castleName || '')
            .split('-')[0]
            .trim()
            .toLowerCase();

        const castleImageMap = {
            castle: castleImg,
            rampart: rampartImg,
            tower: towerImg,
            inferno: infernoImg,
            necropolis: necropolisImg,
            dungeon: dungeonImg,
            stronghold: strongholdImg,
            fortress: fortressImg,
            conflux: confluxImg,
            cove: coveImg,
            factory: factoryImg,
            kronverk: kronverkImg
        };

        return castleImageMap[normalizedName] || null;
    };

    useEffect(() => {
        const fetchActiveTournaments = async () => {
            try {
                const response = await fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`);
                const data = await response.json();

                const usersResponse = await fetch(`${FIREBASE_DATABASE_URL}/users.json`);
                const usersData = await usersResponse.json();
                const historyResponse = await fetch(`${FIREBASE_DATABASE_URL}/games/heroes3.json`);
                const historyData = await historyResponse.json();
                const avatarByNickname = {};
                const countryLookup = buildCountryLookup(usersData);
                const rankByNickname = {};
                const twitchByNickname = {};
                const youtubeByNickname = {};

                const getLatestRating = (u) => {
                    const r = u.ratings;
                    if (typeof r === 'string' && r.includes(',')) {
                        return parseFloat(r.split(',').at(-1)) || 0;
                    }
                    return parseFloat(r) || 0;
                };
                const sortedUsers = Object.values(usersData || {})
                    .filter((u) => u && u.ratings !== undefined)
                    .sort((a, b) => getLatestRating(b) - getLatestRating(a));
                sortedUsers.forEach((user, idx) => {
                    if (user?.enteredNickname) {
                        rankByNickname[user.enteredNickname] = idx + 1;
                    }
                });

                Object.values(usersData || {}).forEach((user) => {
                    if (user?.enteredNickname) {
                        avatarByNickname[user.enteredNickname] = user.avatar || null;
                        twitchByNickname[user.enteredNickname] =
                            extractTwitchLogin(user.twitch) ||
                            extractTwitchLogin(user.links?.twitch) ||
                            extractTwitchLogin(user.twitchDisplayName);
                        youtubeByNickname[user.enteredNickname] =
                            normalizeSocialUrl(user.youtube, 'youtube') ||
                            normalizeSocialUrl(user.links?.youtube, 'youtube');
                    }
                });

                if (response.ok && data) {
                    const liveGamesList = [];
                    const upcomingList = [];
                    Object.keys(data).forEach((tournamentId) => {
                        const tournament = data[tournamentId];
                        if (!includeDemo && isDemoTournament(tournament, tournamentId)) {
                            return;
                        }
                        const tournamentPlayers = Object.values(tournament?.players || {}).filter(Boolean);
                        if (
                            tournament &&
                            isPublicTournament(tournament) &&
                            tournament.status === 'Started!' &&
                            tournament.bracket &&
                            tournament.bracket.playoffPairs
                        ) {
                            tournament.bracket.playoffPairs.forEach((stage, stageIndex) => {
                                if (Array.isArray(stage)) {
                                    stage.forEach((pair, pairIndex) => {
                                        if (
                                            !includeDemo &&
                                            isDemoBracketMatch({
                                                tournament,
                                                team1: pair.team1,
                                                team2: pair.team2
                                            })
                                        ) {
                                            return;
                                        }
                                        const team1Player = tournamentPlayers.find(
                                            (player) => player.name === pair.team1
                                        );
                                        const team2Player = tournamentPlayers.find(
                                            (player) => player.name === pair.team2
                                        );

                                        const bestOf = pair.type === 'bo-5' ? 5 : pair.type === 'bo-3' ? 3 : 1;
                                        const reqWins = Math.floor(bestOf / 2) + 1;
                                        const ps1 = Number(pair.score1) || 0;
                                        const ps2 = Number(pair.score2) || 0;
                                        const seriesDone =
                                            ps1 >= reqWins ||
                                            ps2 >= reqWins ||
                                            pair.winner ||
                                            pair.gameStatus === 'Processed';
                                        const team1Ready = pair.team1 && pair.team1 !== 'TBD' && pair.team1 !== 'null';
                                        const team2Ready = pair.team2 && pair.team2 !== 'TBD' && pair.team2 !== 'null';
                                        const pairPrediction = getHeadToHeadPrediction(
                                            pair.team1,
                                            pair.team2,
                                            historyData,
                                            {
                                                team1Place: team1Player?.placeInLeaderboard,
                                                team2Place: team2Player?.placeInLeaderboard,
                                                team1Rating: pair.ratings1 ?? team1Player?.ratings,
                                                team2Rating: pair.ratings2 ?? team2Player?.ratings,
                                                team1Stars: getTournamentEntryStars(team1Player?.stars ?? pair.stars1),
                                                team2Stars: getTournamentEntryStars(team2Player?.stars ?? pair.stars2)
                                            }
                                        );

                                        const pairOnAir = isPairOnAir(pair);
                                        const activeGame = (pair.games || []).find(isGameSessionActive) || null;
                                        const round = resolveLeagueRound(tournament, pair);
                                        const team1TwitchLogin = resolvePlayerTwitchLogin(pair.team1, {
                                            twitchByNickname,
                                            tournamentPlayer: team1Player,
                                            streamLogin: pair.streamLogin
                                        });
                                        const team2TwitchLogin = resolvePlayerTwitchLogin(pair.team2, {
                                            twitchByNickname,
                                            tournamentPlayer: team2Player
                                        });
                                        const team1YoutubeUrl = resolvePlayerYoutubeUrl(pair.team1, {
                                            youtubeByNickname,
                                            tournamentPlayer: team1Player
                                        });
                                        const team2YoutubeUrl = resolvePlayerYoutubeUrl(pair.team2, {
                                            youtubeByNickname,
                                            tournamentPlayer: team2Player
                                        });

                                        if (pairOnAir && !seriesDone && team1Ready && team2Ready) {
                                            const game = activeGame;
                                            liveGamesList.push({
                                                tournamentId,
                                                tournamentName: tournament.name,
                                                tournamentType: tournament.type || null,
                                                tournamentDate: tournament.date || null,
                                                stageLabel: buildMatchStageLabel(tournament, pair, stageIndex),
                                                team1: pair.team1,
                                                team2: pair.team2,
                                                team1Avatar: avatarByNickname[pair.team1] || null,
                                                team2Avatar: avatarByNickname[pair.team2] || null,
                                                team1CountryCode: lookupCountryCode(
                                                    pair.team1,
                                                    countryLookup,
                                                    team1Player
                                                ),
                                                team2CountryCode: lookupCountryCode(
                                                    pair.team2,
                                                    countryLookup,
                                                    team2Player
                                                ),
                                                score1: pair.score1 || 0,
                                                score2: pair.score2 || 0,
                                                type: pair.type,
                                                stageIndex,
                                                pairIndex,
                                                round,
                                                castle1: game?.castle1 || null,
                                                castle2: game?.castle2 || null,
                                                color1: game?.color1 || pair.color1 || 'red',
                                                color2: game?.color2 || pair.color2 || 'blue',
                                                gameNumber: game ? (game.gameId || 0) + 1 : ps1 + ps2 + 1,
                                                team1Stars: getTournamentEntryStars(team1Player?.stars ?? pair.stars1),
                                                team2Stars: getTournamentEntryStars(team2Player?.stars ?? pair.stars2),
                                                team1TwitchLogin,
                                                team2TwitchLogin,
                                                team1YoutubeUrl,
                                                team2YoutubeUrl,
                                                team1Place:
                                                    rankByNickname[pair.team1] ||
                                                    team1Player?.placeInLeaderboard ||
                                                    '-',
                                                team2Place:
                                                    rankByNickname[pair.team2] ||
                                                    team2Player?.placeInLeaderboard ||
                                                    '-',
                                                team1Rating: parseNumericValue(pair.ratings1 ?? team1Player?.ratings),
                                                team2Rating: parseNumericValue(pair.ratings2 ?? team2Player?.ratings),
                                                team1Prediction: pairPrediction.team1,
                                                team2Prediction: pairPrediction.team2,
                                                gold1: game?.gold1 || 0,
                                                gold2: game?.gold2 || 0,
                                                restart1_111: game?.restart1_111 || 0,
                                                restart1_112: game?.restart1_112 || 0,
                                                restart2_111: game?.restart2_111 || 0,
                                                restart2_112: game?.restart2_112 || 0,
                                                restartsFinished: Boolean(game?.restartsFinished),
                                                scheduledAt: pair.scheduledAt || null,
                                                statusLabel: 'Live',
                                                sessionActive: true,
                                                variant: 'live'
                                            });
                                        }

                                        if (
                                            !seriesDone &&
                                            team1Ready &&
                                            team2Ready &&
                                            !pairOnAir &&
                                            hasScheduledAt(pair)
                                        ) {
                                            upcomingList.push({
                                                tournamentId,
                                                tournamentName: tournament.name,
                                                tournamentType: tournament.type || null,
                                                tournamentDate: pair.scheduledAt || null,
                                                stageLabel: buildMatchStageLabel(tournament, pair, stageIndex),
                                                team1: pair.team1,
                                                team2: pair.team2,
                                                team1Avatar: avatarByNickname[pair.team1] || null,
                                                team2Avatar: avatarByNickname[pair.team2] || null,
                                                team1CountryCode: lookupCountryCode(
                                                    pair.team1,
                                                    countryLookup,
                                                    team1Player
                                                ),
                                                team2CountryCode: lookupCountryCode(
                                                    pair.team2,
                                                    countryLookup,
                                                    team2Player
                                                ),
                                                score1: ps1,
                                                score2: ps2,
                                                scheduledAt: pair.scheduledAt || null,
                                                type: pair.type,
                                                stageIndex,
                                                pairIndex,
                                                round,
                                                team1TwitchLogin,
                                                team2TwitchLogin,
                                                team1YoutubeUrl,
                                                team2YoutubeUrl,
                                                team1Place:
                                                    rankByNickname[pair.team1] ||
                                                    team1Player?.placeInLeaderboard ||
                                                    '-',
                                                team2Place:
                                                    rankByNickname[pair.team2] ||
                                                    team2Player?.placeInLeaderboard ||
                                                    '-',
                                                team1Prediction: pairPrediction.team1,
                                                team2Prediction: pairPrediction.team2,
                                                team1Stars: getTournamentEntryStars(team1Player?.stars ?? pair.stars1),
                                                team2Stars: getTournamentEntryStars(team2Player?.stars ?? pair.stars2),
                                                statusLabel: ps1 + ps2 > 0 ? 'Next map' : 'Upcoming'
                                            });
                                        }
                                    });
                                }
                            });
                        }
                    });
                    setLiveGames(liveGamesList);
                    setUpcomingMatches(upcomingList);
                    setNextRegistrationCup(pickNextRegistrationCup(data, { includeDemo }));
                    setHomeOpenCups(pickHomeOpenCups(data, { includeDemo }));
                }
            } catch (error) {
                console.error('Error fetching tournaments:', error);
            }
        };

        fetchActiveTournaments();
    }, [includeDemo]);

    useEffect(() => {
        let cancelled = false;

        const loadStreams = async () => {
            const logins = new Set();
            [...liveGames, ...upcomingMatches].forEach((match) => {
                [match.commentatorStreamLogin, match.streamLogin, match.team1TwitchLogin, match.team2TwitchLogin]
                    .map((value) => extractTwitchLogin(value))
                    .filter(Boolean)
                    .forEach((login) => logins.add(login));
            });

            if (logins.size === 0) {
                if (!cancelled) {
                    setLiveLogins(new Set());
                }
                return;
            }

            try {
                const liveSet = await fetchTwitchLiveLogins([...logins]);
                if (!cancelled) {
                    setLiveLogins(liveSet);
                }
            } catch {
                if (!cancelled) {
                    setLiveLogins(new Set());
                }
            }
        };

        loadStreams();
        const interval = setInterval(loadStreams, 120000);

        return () => {
            cancelled = true;
            clearInterval(interval);
        };
    }, [liveGames, upcomingMatches]);

    const signedInNickname = useMemo(() => {
        const fromContext = String(authCtx.userNickName || '').trim();
        if (fromContext) {
            return fromContext;
        }
        if (typeof window === 'undefined') {
            return '';
        }
        return String(localStorage.getItem('userName') || '').trim();
    }, [authCtx.userNickName]);

    useEffect(() => {
        if (!signedInNickname) {
            setMyUpcomingMatches([]);
            setMyTournamentsById({});
            return undefined;
        }

        let cancelled = false;

        const loadMyMatches = async () => {
            try {
                const [matches, tournamentsResponse] = await Promise.all([
                    fetchMyUpcomingMatches(signedInNickname, FIREBASE_DATABASE_URL, { includeDemo }),
                    fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`)
                ]);
                const tournamentsData = tournamentsResponse.ok ? await tournamentsResponse.json() : {};
                if (!cancelled) {
                    setMyUpcomingMatches(matches);
                    setMyTournamentsById(tournamentsData || {});
                }
            } catch (error) {
                console.error('Error loading home upcoming matches:', error);
                if (!cancelled) {
                    setMyUpcomingMatches([]);
                }
            }
        };

        loadMyMatches();
        return () => {
            cancelled = true;
        };
    }, [signedInNickname, includeDemo, myMatchesRefreshKey]);

    const previewUpcoming = useMemo(() => upcomingMatches.slice(0, MATCH_CENTER_PREVIEW_LIMIT), [upcomingMatches]);
    const previewLive = useMemo(
        () => liveGames.slice(0, MATCH_CENTER_PREVIEW_LIMIT).map((match) => ({ ...match, variant: 'live' })),
        [liveGames]
    );
    const remainingUpcoming = previewUpcoming;
    const matchCenterFullyEmpty = previewLive.length === 0 && upcomingMatches.length === 0;
    const hotaWinProbPairs = useMemo(
        () => [...previewLive, ...previewUpcoming].map((match) => ({ team1: match.team1, team2: match.team2 })),
        [previewLive, previewUpcoming]
    );
    const hotaWinProbs = useHotaWinProbs(hotaWinProbPairs);

    const getBracketLink = getTournamentMatchLink;

    const renderAnnouncementCard = (match, key) => {
        const hota = hotaWinProbs[hotaWinProbPairKey(match.team1, match.team2)];
        const streamLogin = pickMatchStreamLogin(match, liveLogins);
        const streamLive = Boolean(streamLogin && liveLogins.has(streamLogin));
        const sessionActive = Boolean(match.sessionActive);

        return (
            <MatchAnnouncementCard
                key={key}
                to={getBracketLink(match)}
                team1={match.team1}
                team2={match.team2}
                team1Avatar={match.team1Avatar}
                team2Avatar={match.team2Avatar}
                team1CountryCode={match.team1CountryCode}
                team2CountryCode={match.team2CountryCode}
                score1={match.score1}
                score2={match.score2}
                tournamentName={match.tournamentName}
                tournamentType={match.tournamentType}
                stageLabel={match.stageLabel}
                tournamentDate={match.tournamentDate}
                variant={match.variant || 'upcoming'}
                statusLabel={match.statusLabel}
                type={match.type}
                compact
                castle1Image={getCastleImage(match.castle1)}
                castle2Image={getCastleImage(match.castle2)}
                gameNumber={match.gameNumber}
                team1Stars={match.team1Stars}
                team2Stars={match.team2Stars}
                team1Prediction={match.team1Prediction}
                team2Prediction={match.team2Prediction}
                team1HotaPrediction={hota?.team1 ?? null}
                team2HotaPrediction={hota?.team2 ?? null}
                team1TwitchLogin={match.team1TwitchLogin}
                team2TwitchLogin={match.team2TwitchLogin}
                team1YoutubeUrl={match.team1YoutubeUrl}
                team2YoutubeUrl={match.team2YoutubeUrl}
                matchCenterUrl={getMatchCenterLink(match)}
                streamLive={streamLive}
                sessionActive={sessionActive}
            />
        );
    };

    return (
        <section className={classes.starting}>
            <HomeHeroCtas />
            <div className={classes.homeLayout}>
                <div className={classes.homeMain}>
                    <div className={`${classes.matchCenterSection} ${classes.homeSectionFirst}`}>
                        <div className={classes.sectionHeader}>
                            <div>
                                <h2 className={classes.matchCenterTitle}>{t('home.matchCenter.title')}</h2>
                                <p className={classes.matchCenterSubtitle}>{t('home.matchCenter.subtitle')}</p>
                            </div>
                            <div className={classes.matchCenterLinks}>
                                <Link to="/live" className={classes.viewAllLink}>
                                    {t('home.matchCenter.openLiveArena')}
                                </Link>
                                <Link to="/tournaments/homm3?status=started" className={classes.viewAllLink}>
                                    {t('home.matchCenter.viewAllTournaments')}
                                </Link>
                            </div>
                        </div>

                        <div className={classes.matchCenterDeck}>
                            {myUpcomingMatches.length > 0 ? (
                                <div className={classes.matchFeedBlock}>
                                    <MyUpcomingMatchesSection
                                        matches={myUpcomingMatches.slice(0, 3)}
                                        title={t('myMatches.section.homeTitle')}
                                        embedded
                                        titleClassName={classes.matchCenterLabel}
                                        listClassName={classes.announcementList}
                                        variant="player"
                                        tournamentsById={myTournamentsById}
                                        onRefresh={() => setMyMatchesRefreshKey((key) => key + 1)}
                                    />
                                </div>
                            ) : null}
                            {previewLive.length > 0 ? (
                                <div className={classes.matchFeedBlock}>
                                    <h3 className={classes.matchCenterLabel}>{t('home.matchCenter.liveNow')}</h3>
                                    <div className={classes.announcementList}>
                                        {previewLive.map((match, index) =>
                                            renderAnnouncementCard(
                                                match,
                                                `live-${match.tournamentId}-${match.stageIndex}-${match.pairIndex}-${match.gameNumber || 0}-${index}`
                                            )
                                        )}
                                    </div>
                                    {liveGames.length > MATCH_CENTER_PREVIEW_LIMIT && (
                                        <Link to="/live" className={classes.viewMoreLink}>
                                            {t('home.matchCenter.moreLive', {
                                                count: liveGames.length - MATCH_CENTER_PREVIEW_LIMIT
                                            })}
                                        </Link>
                                    )}
                                </div>
                            ) : nextRegistrationCup ? (
                                <MatchCenterNextCupPromo cup={nextRegistrationCup} />
                            ) : (
                                <MatchCenterHomeIdle />
                            )}

                            {!matchCenterFullyEmpty ? (
                                <div className={classes.matchFeedBlock}>
                                    <h3 className={classes.matchCenterLabel}>{t('home.matchCenter.upcoming')}</h3>
                                    {upcomingMatches.length > 0 ? (
                                        <>
                                            <div className={classes.announcementList}>
                                                {remainingUpcoming.map((match, index) =>
                                                    renderAnnouncementCard(
                                                        { ...match, variant: 'upcoming' },
                                                        `upcoming-${match.tournamentId}-${match.stageIndex}-${match.pairIndex}-${index}`
                                                    )
                                                )}
                                            </div>
                                            {upcomingMatches.length > MATCH_CENTER_PREVIEW_LIMIT && (
                                                <Link to="/live" className={classes.viewMoreLink}>
                                                    {t('home.matchCenter.moreUpcoming', {
                                                        count: upcomingMatches.length - MATCH_CENTER_PREVIEW_LIMIT
                                                    })}
                                                </Link>
                                            )}
                                        </>
                                    ) : (
                                        <p className={classes.emptyUpcoming}>{t('home.matchCenter.emptyUpcoming')}</p>
                                    )}
                                </div>
                            ) : null}
                        </div>
                    </div>
                    <HomeOpenCups cups={homeOpenCups} />
                </div>

                <aside className={classes.homeSidebar} aria-label="Tournament support and prize pools">
                    <PrizePoolPanel compact layered showNote={false} emptyTone="scene" />
                    <GazetteHomeDigest />
                </aside>
            </div>
            <PartnersAndStreamers />
        </section>
    );
};

export default StartingPageContent;

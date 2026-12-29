import { FIREBASE_DATABASE_URL } from '../../../config/firebase';
import { authFetch } from '../../../api/authFetch';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { lookForUserId, fetchLeaderboard, snapshotLeaderboardRanks, getTournamentPrizeLabel } from '../../../api/api';
import { resolveCountryCode } from '../../../utils/country';
import {
    PARTICIPANT_STATUS,
    WAITLIST_PLAYER_NOTICE,
    buildParticipantRegistrationFields,
    countConfirmedBracketParticipants,
    countPendingBracketParticipants,
    findTournamentParticipantEntryByNickname,
    getConfirmedBracketParticipantsObject,
    getEffectiveParticipantStatus,
    tournamentRequiresHostConfirmation
} from '../../../utils/tournamentParticipantStatus';
import { fetchMatcherinoBountyByUrl, getTournamentMatcherinoUrl } from '../../../utils/matcherino';
import { getBracketGenerationPlayerList, validateBracketStartRoster } from '../../../utils/tournamentBracketRoster';
import AuthContext from '../../../store/auth-context';
import { useIncludeDemoContent } from '../../../context/demo-view-mode-context';
import { isDemoTournament } from '../../../utils/tournamentDemo';
import { useAddTournament } from '../../../store/add-tournament-context';
import { assignTournamentSeason, fetchSeasons } from '../../../api/seasons';
import { refreshSeasonCupPointsAfterTournamentFinish } from '../../../api/seasonCupPoints';
import { fetchUserEntitlements } from '../../../api/hostEntitlements';
import { canAssignTournamentSeason, canUseSeasonCupPoints } from '../../../config/hostPlans';
import { SEASON_POINTS_PRESETS } from '../../../utils/seasonCupPoints';
import { deleteTournament, getTournamentData } from '../../tournaments/tournament_api';
import SeasonBar from './Seasons/SeasonBar';
import TournamentListFilterBar from './TournamentListFilterBar';
import { buildSeasonRows } from '../../../utils/seasonData';
import {
    applyTournamentListFiltersToSearchParams,
    collectArchiveYears,
    DEFAULT_TOURNAMENT_LIST_FILTERS,
    filterTournaments,
    hasActiveTournamentListFilters,
    matchesTournamentStatusFilter,
    parseSortByFromSearchParams,
    parseTournamentListFiltersFromSearchParams,
    sortTournamentsForList
} from '../../../utils/tournamentListFilters';
import { getEffectiveTournamentStatus } from '../../../utils/tournamentDisplayStatus';
import { getTournamentListPrizeBadge } from '../../../utils/tournamentListPrizeBadge';
import { buildTournamentListMetaParts } from '../../../utils/tournamentListCardMeta';
import { isShowmatchTournament } from '../../../utils/tournamentFormats';
import useDocumentMeta from '../../../hooks/useDocumentMeta';
import { useLocale } from '../../../i18n/locale-context';
import CopyShareLinkButton from '../../Share/CopyShareLinkButton';
import TournamentListScopeTabs from './TournamentListScopeTabs';
import LiveDrawCeremony from '../../LiveDraw/LiveDrawCeremony';
import { usesLiveDraw } from '../../../utils/liveDraw';
import StarsComponent from '../../Stars/Stars';
import { SwosPodiumCupForPlace } from '../../SwosPodiumCup/SwosPodiumCup';
import classes from './Tournaments.module.css';
import { TournamentBracket, renderPlayerList } from './tournamentsBracket';
import {
    canDeleteTournament,
    canInviteTournamentPlayers,
    canKickTournamentPlayer,
    isPublicTournament,
    isStrictCastlePickEnabled,
    isTournamentCreator,
    isTournamentDeleteBlocked
} from '../../../utils/tournamentVisibility';
import { resolveDemoCupPlayerDisplayName } from '../../../utils/tournamentDemo';
import { isRegistrationOpen } from '../../../utils/tournamentAttendance';
import TournamentRegistrationModal from './TournamentRegistrationModal';
import MatcherinoEventDetailsCard from '../../Matcherino/MatcherinoEventDetailsCard';
import {
    canLeaveTournament,
    clearPendingParticipants,
    kickPlayerFromTournament,
    leaveTournament,
    canManageBountyTargets,
    setParticipantSlotStatus,
    setTournamentBountyMode,
    updateParticipantBountyFields
} from '../../../api/tournamentRegistration';
import { buildDoublesTeamRegistrationFields, isDoublesTournament } from '../../../utils/tournamentDoubles';
import {
    approveCommentatorRequest,
    rejectCommentatorRequest,
    requestTournamentCommentator,
    setTournamentCommentating,
    withdrawCommentatorRequest
} from '../../../api/tournamentCommentators';
import { getFirebaseUid } from '../../../api/authFetch';
import { extractTwitchLogin, getTwitchWatchUrl } from '../../../utils/twitchUtils';
import {
    canManageCommentatorRequests,
    canRequestTournamentCommentator,
    canToggleTournamentCommentating,
    getApprovedCommentator,
    getApprovedCommentators,
    getCommentatorRequestForUser,
    getPendingCommentatorRequests
} from '../../../utils/tournamentCommentators';
import { getTournamentEntryStars, refreshAndFreezeTournamentStars } from '../../../utils/playerStars';
import {
    TOURNAMENT_SKILL_TIER_HEADER_LABEL,
    TOURNAMENT_SKILL_TIER_HEADER_TITLE,
    TOURNAMENT_WINNERS_CUP_LABEL,
    TOURNAMENT_WINNERS_CUP_TITLE
} from '../../../utils/tournamentCardUi';
import { parseTournamentHubTab, setTournamentHubTabParam } from '../../../utils/tournamentHub';
import TournamentHub from './TournamentHub/TournamentHub';
import HostOrganizerBadge from '../../billing/HostOrganizerBadge';
import PilotBugReportButton from './PilotBugReportButton';
import { hasHotaMatchRegulations } from '../../../utils/hotaTemplatePresets';
import {
    calculateSwissTotalRounds,
    createSwissRoundDeadline,
    CS_SWISS_LOSS_LIMIT,
    CS_SWISS_WIN_TARGET,
    generateSwissRound1Pairings,
    normalizeGameType
} from './swissUtils';
import {
    createDoubleElimPlayoffPairs,
    getDisplayableWinnerEntries,
    getDoubleElimStageLabels,
    isPlaceholderWinnerName,
    resolveThirdPlaceFromPlayoffPairs
} from './loserBracketUtils';
import {
    isChampionsLeagueTwoGroupType,
    isChampionsLeagueType,
    isGroupDrawGridComplete,
    orderPlayersFromWheelPairs,
    prepareChampionsLeagueFromDrawGrid,
    prepareChampionsLeagueGroupStage
} from './championsLeagueUtils';
import { fetchHotaLeaderboard } from '../../../api/hotaMeta';
import {
    canSelfRegisterWithMinRating,
    evaluateTournamentRatingEligibility,
    formatMinRatingBadgeLabel,
    getSelfRegistrationBlockMessage,
    getTournamentMinRating,
    HOTA_RATING_LEADERBOARD_LIMIT,
    resolveLobbyNicknameForRating
} from '../../../utils/tournamentMinRating';
import { getPlatformCupRegistrationBlockMessage } from '../../../utils/platformCup';

const ADMIN_ONLY_TOURNAMENT_FILTERS = new Set(['registrationFinished', 'live', 'draft']);

const formatTournamentDateLabel = (rawDate) => {
    const date = new Date(rawDate);
    if (Number.isNaN(date.getTime())) {
        return String(rawDate || '').trim();
    }
    return date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });
};

const getStatusDisplayLabel = (status) => {
    if (status === 'Tournament Finished') {
        return 'Finished';
    }
    if (status === 'Started!') {
        return 'Live';
    }
    if (status === 'Registration finished!') {
        return 'Full';
    }
    if (status === 'Registration Started' || status === 'Registration') {
        return 'Registration';
    }
    if (status === 'Pending funding') {
        return 'Pending funding';
    }
    return status;
};

const getCompactPrizeMeta = (tournament) => {
    const label = getTournamentPrizeLabel(tournament);
    if (!label) {
        return null;
    }
    return label.replace(/\s+prize pool$/i, ' pool');
};

/** Repair finished double-elim cups that still have seeded TBD in 3rd place. */
const backfillMissingDoubleElimThirdPlace = async (tournamentList) => {
    if (!Array.isArray(tournamentList) || tournamentList.length === 0) {
        return tournamentList;
    }

    let didChange = false;
    const repaired = [...tournamentList];

    await Promise.all(
        repaired.map(async (tournament, index) => {
            if (tournament?.loserBracket !== true) {
                return;
            }
            if (!String(tournament.status || '').includes('Finished')) {
                return;
            }
            if (!isPlaceholderWinnerName(tournament.winners?.['3rd place'])) {
                return;
            }

            const third = resolveThirdPlaceFromPlayoffPairs(tournament.bracket?.playoffPairs, {
                hasLoserBracket: true
            });
            if (!third) {
                return;
            }

            try {
                const response = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournament.id}/winners/3rd place.json`,
                    {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(third)
                    }
                );
                if (!response.ok) {
                    return;
                }
                didChange = true;
                repaired[index] = {
                    ...tournament,
                    winners: {
                        ...(tournament.winners || {}),
                        '3rd place': third
                    }
                };
            } catch (error) {
                console.warn(`Could not backfill 3rd place for ${tournament.id}:`, error);
            }
        })
    );

    return didChange ? repaired : tournamentList;
};

const getTournamentPlayersObject = (tournament) => {
    const players = tournament?.players;
    return players && typeof players === 'object' ? players : {};
};

const countRegisteredPlayers = (tournament) =>
    Object.values(getTournamentPlayersObject(tournament)).filter(
        (player) => player?.name && player.name.trim() !== '' && player.name.trim() !== 'TBD'
    ).length;

const getAverageTournamentStars = (tournament) => {
    const players = Object.values(getTournamentPlayersObject(tournament)).filter(
        (player) => player?.name && player.name.trim() !== '' && player.name.trim() !== 'TBD'
    );
    if (players.length === 0) {
        return null;
    }

    const total = players.reduce((sum, player) => sum + (Number(player.stars) || 0), 0);
    return total / players.length;
};

const roundToHalfStar = (stars) => Math.round(Number(stars) * 2) / 2;

const getWinnerStars = (tournament, winnerName) => {
    const players = Object.values(getTournamentPlayersObject(tournament));
    const match = players.find((player) => player?.name === winnerName);
    return getTournamentEntryStars(match?.stars);
};

const renderTournamentComplexityAside = (tournament) => {
    const averageStars = getAverageTournamentStars(tournament);
    if (averageStars === null) {
        return null;
    }

    const rounded = roundToHalfStar(averageStars);
    const displayableWinners = getDisplayableWinnerEntries(tournament.winners);
    const showWinnersCupNote = displayableWinners.length > 0;

    const starsTitle =
        rounded > 0
            ? `${TOURNAMENT_SKILL_TIER_HEADER_TITLE} Current average: ${averageStars.toFixed(1)}.`
            : TOURNAMENT_SKILL_TIER_HEADER_TITLE;

    return (
        <div className={classes.tournamentComplexityAside}>
            <p className={classes.tournamentComplexityHelp} title={TOURNAMENT_SKILL_TIER_HEADER_TITLE}>
                {TOURNAMENT_SKILL_TIER_HEADER_LABEL}
            </p>
            {showWinnersCupNote ? (
                <p className={classes.tournamentComplexityHelp} title={TOURNAMENT_WINNERS_CUP_TITLE}>
                    {TOURNAMENT_WINNERS_CUP_LABEL}
                </p>
            ) : null}
            <div className={classes.tournamentAverageStarsRow} title={starsTitle}>
                {rounded > 0 ? (
                    <StarsComponent stars={rounded} />
                ) : (
                    <span className={classes.tournamentAverageStarsDash} aria-hidden="true">
                        —
                    </span>
                )}
            </div>
        </div>
    );
};

const getTournamentViewLabel = (type) => {
    if (type === 'showmatch') {
        return 'View showmatch';
    }
    if (type === 'league') {
        return 'View league';
    }
    if (type === 'swiss') {
        return 'View Swiss';
    }
    if (type === 'cs-swiss') {
        return 'View CS Swiss';
    }
    if (isChampionsLeagueType(type)) {
        return 'View Champions League';
    }
    return 'View bracket';
};

const isScheduleTournamentType = (type) =>
    type === 'showmatch'
        ? false
        : type === 'league' || type === 'swiss' || type === 'cs-swiss' || isChampionsLeagueType(type);

const usesSpinningWheel = (tournament) => usesLiveDraw(tournament);

const getTournamentStatusClass = (status) => {
    if (!status) {
        return '';
    }
    if (status === 'Draft' || status === 'Pending funding') {
        return 'draft';
    }
    if (status === 'Registration' || status.includes('Registration')) {
        return 'registration';
    }
    if (status === 'Started!') {
        return 'started';
    }
    if (status.includes('Finished')) {
        return 'finished';
    }
    return '';
};

const TournamentList = () => {
    const { t } = useLocale();
    const { tournamentId } = useParams();
    const navigate = useNavigate();
    const { openAddTournament, isAddTournamentDisabled, addTournamentHint } = useAddTournament();
    const [searchParams, setSearchParams] = useSearchParams();
    const [tournaments, setTournaments] = useState([]);
    const [seasons, setSeasons] = useState([]);
    const [seasonsError, setSeasonsError] = useState('');
    const [seasonSavingId, setSeasonSavingId] = useState(null);
    const [clickedId, setClickedId] = useState([]);
    const [tournamentStatus, setTournamentStatus] = useState('');
    const [tournamentWinnersObject, setTournamentWinners] = useState('');
    const [showDetails, setShowDetails] = useState(false);
    // const [selectedTournament, setSelectedTournament] = useState(null);
    const [showPlayers, setShowPlayers] = useState(false); // State to toggle visibility
    const [sortBy, setSortBy] = useState(() => parseSortByFromSearchParams(window.location.search));
    const [listFilters, setListFilters] = useState(() =>
        parseTournamentListFiltersFromSearchParams(window.location.search)
    );
    const [matcherinoBountyByUrl, setMatcherinoBountyByUrl] = useState({});
    const [showLiveDraw, setShowLiveDraw] = useState(false);
    const [spinningWheelMode, setSpinningWheelMode] = useState('kickoff');
    const [tournamentPlayers, setTournamentPlayers] = useState({});
    const [allPlayerNicknames, setAllPlayerNicknames] = useState([]);
    const [nicknameQuery, setNicknameQuery] = useState('');
    const [nicknameSuggestions, setNicknameSuggestions] = useState([]);
    const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
    const [addingPlayerTournamentId, setAddingPlayerTournamentId] = useState(null);
    const [fillingRandomTournamentId, setFillingRandomTournamentId] = useState(null);
    const [leavingTournamentId, setLeavingTournamentId] = useState(null);
    const [deletingTournamentId, setDeletingTournamentId] = useState(null);
    const [kickingPlayerKey, setKickingPlayerKey] = useState(null);
    const [rosterActionKey, setRosterActionKey] = useState(null);
    const [matcherinoSupportersByTournamentId, setMatcherinoSupportersByTournamentId] = useState({});
    const [commentatorActionKey, setCommentatorActionKey] = useState(null);
    const [registrationModalTournament, setRegistrationModalTournament] = useState(null);
    const [hotaRatingLeaderboard, setHotaRatingLeaderboard] = useState(null);
    const [hostEntitlements, setHostEntitlements] = useState(null);
    const authCtx = useContext(AuthContext);
    const includeDemo = useIncludeDemoContent();
    let { userNickName, isLogged, isAdmin } = authCtx;

    const canManageTournamentRoster = useCallback(
        (tournament) => (isTournamentCreator(tournament, userNickName) || isAdmin) && canLeaveTournament(tournament),
        [userNickName, isAdmin]
    );

    const canManageSeasonCupPoints = canUseSeasonCupPoints(hostEntitlements, isAdmin);
    const canAssignSeasonOnCup = canAssignTournamentSeason(hostEntitlements, isAdmin);

    useEffect(() => {
        const uid = getFirebaseUid();
        if (!isLogged || !uid) {
            setHostEntitlements(null);
            return undefined;
        }

        let cancelled = false;
        fetchUserEntitlements(uid)
            .then((data) => {
                if (!cancelled) {
                    setHostEntitlements(data);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setHostEntitlements(null);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [isLogged]);

    useEffect(() => {
        if (!isAdmin && ADMIN_ONLY_TOURNAMENT_FILTERS.has(listFilters.statusFilter)) {
            setListFilters((prev) => ({ ...prev, statusFilter: DEFAULT_TOURNAMENT_LIST_FILTERS.statusFilter }));
        }
    }, [isAdmin, listFilters.statusFilter]);

    useEffect(() => {
        let cancelled = false;

        const loadMatcherinoBounties = async () => {
            const urls = [
                ...new Set(tournaments.map((tournament) => getTournamentMatcherinoUrl(tournament)).filter(Boolean))
            ];
            if (urls.length === 0) {
                if (!cancelled) {
                    setMatcherinoBountyByUrl({});
                }
                return;
            }

            const entries = await Promise.all(
                urls.map(async (url) => {
                    const live = await fetchMatcherinoBountyByUrl(url);
                    return [url, live];
                })
            );

            if (cancelled) {
                return;
            }

            setMatcherinoBountyByUrl(Object.fromEntries(entries));
        };

        loadMatcherinoBounties();

        return () => {
            cancelled = true;
        };
    }, [tournaments]);

    useEffect(() => {
        let cancelled = false;

        const loadHotaRatingLeaderboard = async () => {
            try {
                const leaderboard = await fetchHotaLeaderboard({ limit: HOTA_RATING_LEADERBOARD_LIMIT });
                if (!cancelled) {
                    setHotaRatingLeaderboard(Array.isArray(leaderboard) ? leaderboard : []);
                }
            } catch (error) {
                console.error('HotA Meta leaderboard fetch failed (min-rating cups):', error);
                if (!cancelled) {
                    setHotaRatingLeaderboard([]);
                }
            }
        };

        loadHotaRatingLeaderboard();

        return () => {
            cancelled = true;
        };
    }, []);

    const toggleShowPlayers = (competitionId) => {
        setShowPlayers((prev) => {
            const updatedState = {
                ...prev,
                [competitionId]: !prev[competitionId]
            };
            return updatedState;
        });
    };

    useEffect(() => {
        let cancelled = false;

        const loadMatcherinoSupporters = async () => {
            const targets = tournaments.filter((tournament) => {
                if (!showPlayers[tournament.id]) {
                    return false;
                }
                if (!canManageTournamentRoster(tournament)) {
                    return false;
                }
                return Boolean(getTournamentMatcherinoUrl(tournament));
            });

            await Promise.all(
                targets.map(async (tournament) => {
                    const matcherinoUrl = getTournamentMatcherinoUrl(tournament);
                    const live = await fetchMatcherinoBountyByUrl(matcherinoUrl);
                    if (cancelled) {
                        return;
                    }
                    setMatcherinoSupportersByTournamentId((prev) => ({
                        ...prev,
                        [tournament.id]: live.ok ? live.supporters || [] : []
                    }));
                })
            );
        };

        loadMatcherinoSupporters();

        return () => {
            cancelled = true;
        };
    }, [tournaments, showPlayers, canManageTournamentRoster]);

    // let tournamentName = null;
    let maxTournamnetPlayers = 0;

    const normalizeMatchType = (rawType) => {
        const normalized = String(rawType ?? '')
            .toLowerCase()
            .trim();
        if (normalized === 'bo-5' || normalized === '5' || normalized === 'bo5') {
            return 'bo-5';
        }
        if (normalized === 'bo-3' || normalized === '3' || normalized === 'bo3') {
            return 'bo-3';
        }
        return 'bo-1';
    };

    const nicknameRef = useRef();
    // console.log('nicknameRef', nicknameRef);

    const fetchTournaments = async () => {
        try {
            const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`);
            const data = await response.json();
            if (response.ok) {
                const tournamentList = Object.keys(data)
                    .map((key) => {
                        const tournament = data[key];
                        return tournament ? { id: key, ...tournament } : null;
                    })
                    .filter(Boolean);
                const withThirdPlace = await backfillMissingDoubleElimThirdPlace(tournamentList);
                setTournaments(withThirdPlace);
            } else {
                console.error('Failed to fetch tournaments:', data);
            }
        } catch (error) {
            console.error('Error fetching tournaments:', error);
        }
    };

    const loadSeasons = async () => {
        try {
            const list = await fetchSeasons();
            setSeasons(list);
            setSeasonsError('');
        } catch (error) {
            console.error('Error fetching seasons:', error);
            setSeasons([]);
            setSeasonsError(error.message || 'Could not load seasons.');
        }
    };

    const syncListQueryParams = (nextFilters, nextSortBy = sortBy) => {
        const next = applyTournamentListFiltersToSearchParams(searchParams, nextFilters, { sortBy: nextSortBy });
        const season = searchParams.get('season');
        if (season) {
            next.set('season', season);
        } else {
            next.delete('season');
        }
        setSearchParams(next);
    };

    const updateListFilters = (nextFilters) => {
        setListFilters(nextFilters);
        syncListQueryParams(nextFilters, sortBy);
    };

    const resetListFilters = () => {
        updateListFilters({ ...DEFAULT_TOURNAMENT_LIST_FILTERS });
    };

    const handleListScopeChange = (nextScope) => {
        const patch = { ...listFilters, listScope: nextScope };
        if (nextScope === 'archive') {
            if (patch.statusFilter === 'all') {
                patch.statusFilter = 'finished';
            }
        } else if (patch.statusFilter === 'finished') {
            patch.statusFilter = DEFAULT_TOURNAMENT_LIST_FILTERS.statusFilter;
            patch.archiveYear = DEFAULT_TOURNAMENT_LIST_FILTERS.archiveYear;
        }
        if (nextScope !== 'archive') {
            patch.archiveYear = DEFAULT_TOURNAMENT_LIST_FILTERS.archiveYear;
        }
        updateListFilters(patch);
    };

    const handleArchiveYearChange = (year) => {
        updateListFilters({ ...listFilters, archiveYear: year });
    };

    const handleSortChange = (nextSort) => {
        setSortBy(nextSort);
        syncListQueryParams(listFilters, nextSort);
    };

    const selectSeason = (seasonId) => {
        const next = new URLSearchParams(searchParams);
        if (seasonId) {
            next.set('season', seasonId);
        } else {
            next.delete('season');
        }
        setSearchParams(next);
    };

    const handleAssignSeason = async (cupId, seasonId) => {
        if (!isAdmin && !canAssignSeasonOnCup && seasonId) {
            authCtx.setNotificationShown(
                true,
                'Assigning a season requires an All-Access ($20) pass or Pro subscription.',
                'warning',
                7
            );
            return;
        }
        setSeasonSavingId(cupId);
        try {
            const nextId = await assignTournamentSeason(cupId, seasonId);
            setTournaments((prev) =>
                prev.map((tournament) => {
                    if (tournament.id !== cupId) {
                        return tournament;
                    }
                    const next = { ...tournament };
                    if (nextId) {
                        next.seasonId = nextId;
                    } else {
                        delete next.seasonId;
                    }
                    return next;
                })
            );
            try {
                await refreshSeasonCupPointsAfterTournamentFinish(cupId);
            } catch (refreshError) {
                console.warn('Season cup standings refresh failed:', refreshError);
            }
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not update the season.', 'error', 6);
        } finally {
            setSeasonSavingId(null);
        }
    };

    const fetchAllPlayerNicknames = async () => {
        try {
            const response = await authFetch(`${FIREBASE_DATABASE_URL}/users.json`);
            const data = await response.json();
            if (!response.ok || !data) {
                setAllPlayerNicknames([]);
                return;
            }

            const nicknames = Object.values(data)
                .map((user) => user?.enteredNickname)
                .filter((nickname) => typeof nickname === 'string' && nickname.trim() !== '');

            setAllPlayerNicknames([...new Set(nicknames)]);
        } catch (error) {
            console.error('Error fetching player nicknames:', error);
            setAllPlayerNicknames([]);
        }
    };

    const updateNicknameSuggestions = (value, tournamentPlayersObj) => {
        const query = value.trim().toLowerCase();
        if (!query) {
            setNicknameSuggestions([]);
            setActiveSuggestionIndex(-1);
            return;
        }

        const alreadyRegistered = new Set(
            Object.values(tournamentPlayersObj || {})
                .filter((player) => player && player.name)
                .map((player) => player.name.toLowerCase())
        );

        const filtered = allPlayerNicknames
            .filter(
                (nickname) => nickname.toLowerCase().includes(query) && !alreadyRegistered.has(nickname.toLowerCase())
            )
            .slice(0, 8);

        setNicknameSuggestions(filtered);
        setActiveSuggestionIndex(filtered.length > 0 ? 0 : -1);
    };

    const handleNicknameKeyDown = (event, tournament) => {
        if (!nicknameSuggestions.length) {
            return;
        }

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveSuggestionIndex((prev) => {
                const next = prev < nicknameSuggestions.length - 1 ? prev + 1 : 0;
                return next;
            });
            return;
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveSuggestionIndex((prev) => {
                const next = prev > 0 ? prev - 1 : nicknameSuggestions.length - 1;
                return next;
            });
            return;
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            const selectedByDefault =
                activeSuggestionIndex >= 0 ? nicknameSuggestions[activeSuggestionIndex] : nicknameSuggestions[0];
            if (selectedByDefault) {
                setNicknameQuery(selectedByDefault);
                setNicknameSuggestions([]);
                setActiveSuggestionIndex(-1);
                addUserTournament(tournament.id, selectedByDefault, tournament.players, tournament.maxPlayers, {
                    isAdminManagedAdd: true
                });
                return;
            }

            const selectedNickname = nicknameQuery.trim();
            if (!selectedNickname) {
                return;
            }

            addUserTournament(tournament.id, selectedNickname, tournament.players, tournament.maxPlayers, {
                isAdminManagedAdd: true
            });
        }
    };

    useEffect(() => {
        fetchTournaments();
        fetchAllPlayerNicknames();
        loadSeasons();
    }, []);

    useEffect(() => {
        const refreshSeasons = () => {
            loadSeasons();
        };
        window.addEventListener('konoplay:season-created', refreshSeasons);
        return () => window.removeEventListener('konoplay:season-created', refreshSeasons);
    }, []);

    useEffect(() => {
        const parsedFilters = parseTournamentListFiltersFromSearchParams(searchParams);
        const parsedSort = parseSortByFromSearchParams(searchParams);
        setListFilters((prev) => {
            const same =
                prev.searchQuery === parsedFilters.searchQuery &&
                prev.statusFilter === parsedFilters.statusFilter &&
                prev.openSlotsOnly === parsedFilters.openSlotsOnly &&
                prev.entryFilter === parsedFilters.entryFilter &&
                prev.prizeFilter === parsedFilters.prizeFilter &&
                prev.ratingFilter === parsedFilters.ratingFilter &&
                prev.formatFilter === parsedFilters.formatFilter;
            return same ? prev : parsedFilters;
        });
        setSortBy((prev) => (prev === parsedSort ? prev : parsedSort));
    }, [searchParams]);

    // Auto-open tournament view if tournamentId is in URL
    useEffect(() => {
        if (tournamentId && tournaments.length > 0) {
            const tournament = tournaments.find((t) => t.id === tournamentId);
            if (tournament) {
                setClickedId(tournamentId);
                setTournamentStatus(tournament.status);
                setTournamentWinners(tournament.winners || '');

                if (tournament.status === 'Registration finished!' && usesSpinningWheel(tournament)) {
                    setTournamentPlayers(getConfirmedBracketParticipantsObject(tournament.players || {}));
                    setSpinningWheelMode(isChampionsLeagueType(tournament.type) ? 'champions-league' : 'kickoff');
                    setShowLiveDraw(true);
                    setShowDetails(false);
                } else {
                    setShowDetails(true);
                    setShowLiveDraw(false);
                }
            }
        } else if (!tournamentId) {
            setShowDetails(false);
            setShowLiveDraw(false);
        }
    }, [tournamentId, tournaments]);

    const checkRegisterUser = (currentUser, players) => {
        const registeredPlayers = Object.values(getTournamentPlayersObject({ players })).filter(
            (player) => player !== null
        );
        return registeredPlayers.some((player) => player.name === currentUser);
    };

    const canManageCupBounty = (tournament) =>
        (isTournamentCreator(tournament, userNickName) || isAdmin) && canManageBountyTargets(tournament);

    const buildRosterManagementOptions = (tournament) => {
        const canRoster = canManageTournamentRoster(tournament);
        const canBounty = canManageCupBounty(tournament);
        if (!canRoster && !canBounty) {
            return null;
        }

        const actionKeyPrefix = `${tournament.id}:`;
        return {
            canManage: canRoster,
            canManageBounty: canBounty,
            actionKeyPrefix,
            rosterActionKey,
            matcherinoSupporters: matcherinoSupportersByTournamentId[tournament.id] || [],
            onConfirm: canRoster ? (playerKey) => handleConfirmParticipantSlot(tournament, playerKey) : undefined,
            onDecline: canRoster
                ? (playerKey, playerName) => handleDeclineWaitlistEntry(tournament, playerKey, playerName)
                : undefined,
            onDemote: canRoster ? (playerKey) => handleDemoteConfirmedParticipant(tournament, playerKey) : undefined,
            onClearUnconfirmed: canRoster ? () => handleClearUnconfirmedParticipants(tournament) : undefined,
            onToggleBountyMode: canBounty ? (enabled) => handleToggleBountyMode(tournament, enabled) : undefined,
            onToggleBoss: canBounty
                ? (playerKey, _player, isBoss) => handleToggleParticipantBoss(tournament, playerKey, isBoss)
                : undefined,
            onSetBountyLabel: canBounty
                ? (playerKey, label) => handleSetParticipantBountyLabel(tournament, playerKey, label)
                : undefined
        };
    };

    const buildPlayerListOptions = (tournament) => ({
        tournament,
        maxPlayers: tournament.maxPlayers,
        matcherinoUrl: getTournamentMatcherinoUrl(tournament),
        canKick: canKickTournamentPlayer(tournament, { isAdmin, userNickName }),
        onKick: (playerKey, playerName) => handleKickPlayer(tournament, playerKey, playerName),
        kickingPlayerKey: kickingPlayerKey?.startsWith(`${tournament.id}:`)
            ? kickingPlayerKey.slice(`${tournament.id}:`.length)
            : null,
        rosterManagement: buildRosterManagementOptions(tournament)
    });

    const addUserTournament = async (
        tourId,
        nickname,
        currentTournamentPlayers,
        maxPlayers,
        options = { isAdminManagedAdd: false }
    ) => {
        if (addingPlayerTournamentId === tourId) {
            return;
        }

        setAddingPlayerTournamentId(tourId);

        try {
            const normalizedNickname = (nickname || '').trim();
            if (!normalizedNickname) {
                authCtx.setNotificationShown(true, 'Please enter a player nickname.', 'error', 4);
                return;
            }

            // Resolve nickname case-insensitively to avoid null lookups when casing differs.
            const matchedNickname =
                allPlayerNicknames.find((n) => n.toLowerCase() === normalizedNickname.toLowerCase()) ||
                normalizedNickname;

            const user = await lookForUserId(matchedNickname, 'full');
            const userId = await lookForUserId(matchedNickname);

            if (!userId || !user) {
                authCtx.setNotificationShown(true, `Player "${normalizedNickname}" was not found.`, 'error', 5);
                return;
            }

            const userResponse = await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`, {
                method: 'GET'
            });

            const data = await userResponse.json();

            if (!data) {
                authCtx.setNotificationShown(true, `Player "${matchedNickname}" has invalid profile data.`, 'error', 5);
                return;
            }

            let userStars = data.stars ?? 0;

            const lastRating = data.ratings
                ? parseFloat(data.ratings.split(',').pop().trim()).toFixed(2)
                : parseFloat(0).toFixed(2);

            let userRatings = lastRating;

            let placeInLeaderboard = await fetchLeaderboard(data);

            let tournamentData = await getTournamentData(tourId);

            const basePlayerName = user.name || matchedNickname;
            const displayName = options.isAdminManagedAdd
                ? resolveDemoCupPlayerDisplayName(tournamentData, basePlayerName)
                : basePlayerName;

            const userData = {
                name: displayName,
                stars: userStars,
                ratings: userRatings,
                placeInLeaderboard: placeInLeaderboard,
                registeredUid: getFirebaseUid() || null,
                siteUserId: userId,
                countryCode: resolveCountryCode(data)
            };

            const lobbyNickname = resolveLobbyNicknameForRating(data, matchedNickname);
            const isSelfRegistration =
                !!authCtx.userNickName && matchedNickname.toLowerCase() === authCtx.userNickName.toLowerCase();

            if (!options.isAdminManagedAdd && isSelfRegistration) {
                const platformBlock = getPlatformCupRegistrationBlockMessage(tournamentData, data, {});
                if (platformBlock) {
                    authCtx.setNotificationShown(true, platformBlock, 'error', 8);
                    return;
                }

                if (getTournamentMinRating(tournamentData)) {
                    if (hotaRatingLeaderboard === null) {
                        authCtx.setNotificationShown(
                            true,
                            'HotA Meta rating data is still loading. Please try again in a moment.',
                            'warning',
                            5
                        );
                        return;
                    }

                    const eligibility = evaluateTournamentRatingEligibility(
                        tournamentData,
                        lobbyNickname,
                        hotaRatingLeaderboard
                    );

                    if (!canSelfRegisterWithMinRating(eligibility, tournamentData)) {
                        authCtx.setNotificationShown(
                            true,
                            getSelfRegistrationBlockMessage(eligibility) ||
                                'You do not meet the minimum rating requirement for this cup.',
                            'error',
                            8
                        );
                        return;
                    }

                    if (eligibility.kind === 'eligible') {
                        userData.hotaRatingAtRegistration = eligibility.rating;
                    } else if (eligibility.kind === 'unranked') {
                        userData.ratingUnverified = true;
                    }
                }
            }

            const registeredCount = Object.values(currentTournamentPlayers || {}).filter(
                (player) => player?.name && player.name.trim() !== '' && player.name.trim() !== 'TBD'
            ).length;
            const usesWaitlist = tournamentRequiresHostConfirmation(tournamentData);

            if (!options.isAdminManagedAdd && !usesWaitlist && registeredCount >= Number(maxPlayers)) {
                authCtx.setNotificationShown(true, 'Tournament is already full.', 'warning', 5);
                return;
            }

            if (isChampionsLeagueType(tournamentData?.type) && registeredCount >= Number(maxPlayers)) {
                authCtx.setNotificationShown(
                    true,
                    `Champions League is full (${maxPlayers}/${maxPlayers} players).`,
                    'warning',
                    5
                );
                return;
            }

            if (tournamentData.preparedBracket) {
                substituteTBDPlayer({ name: displayName }, tourId, userStars, userRatings);
            } else {
                console.log('Tournament does not have a prepared bracket.');
            }

            Object.assign(
                userData,
                buildParticipantRegistrationFields(tournamentData, {
                    privilegedRegistration: Boolean(options.isAdminManagedAdd)
                })
            );

            if (isDoublesTournament(tournamentData) && !options.isAdminManagedAdd && isSelfRegistration) {
                const partnerNickname = String(options.partnerNickname || '').trim();
                if (!partnerNickname) {
                    authCtx.setNotificationShown(
                        true,
                        "Enter your partner's nickname to register a 2v2 team.",
                        'warning',
                        5
                    );
                    return;
                }
                const partnerId = await lookForUserId(partnerNickname);
                if (!partnerId) {
                    authCtx.setNotificationShown(true, `Partner "${partnerNickname}" was not found.`, 'error', 5);
                    return;
                }
                Object.assign(
                    userData,
                    buildDoublesTeamRegistrationFields(options.teamName, partnerNickname, displayName)
                );
            }

            const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tourId}/players/.json`, {
                method: 'POST',
                body: JSON.stringify(userData),
                headers: {
                    'Content-Type': 'application/json'
                }
            });

            if (response.ok && isSelfRegistration && !options.isAdminManagedAdd) {
                const onWaitlist = tournamentRequiresHostConfirmation(tournamentData);
                const unverifiedRating = Boolean(userData.ratingUnverified);
                authCtx.setNotificationShown(
                    true,
                    onWaitlist
                        ? unverifiedRating
                            ? 'You joined the waitlist as Unranked / Rating unverified (pending host confirmation).'
                            : 'You joined the waitlist (pending host confirmation).'
                        : 'Registered for the tournament!',
                    onWaitlist ? 'warning' : 'success',
                    onWaitlist ? 8 : 5
                );
            }

            if (response.ok && options.isAdminManagedAdd) {
                authCtx.setNotificationShown(true, `${matchedNickname} added to the tournament.`, 'success', 4);
            }

            if (
                response.ok &&
                !tournamentRequiresHostConfirmation(tournamentData) &&
                registeredCount === +maxPlayers - 1
            ) {
                const tournamentStatusResponseModal = confirmWindow(
                    `Are you sure you want to update tournament's status to 'Registration Finished'?`
                );
                if (tournamentStatusResponseModal) {
                    const tournamentStatusResponse = await authFetch(
                        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tourId}/status.json`,
                        {
                            method: 'PUT',
                            body: JSON.stringify('Registration finished!'),
                            headers: {
                                'Content-Type': 'application/json'
                            }
                        }
                    );
                    if (tournamentStatusResponse.ok) {
                        authCtx.setNotificationShown(
                            true,
                            'Tournament status updated to Registration Finished!',
                            'success',
                            4
                        );
                    } else {
                        authCtx.setNotificationShown(true, 'Failed to update tournament status.', 'error', 5);
                    }
                }
            }

            // Do not hard-reload the page: it clears notification state before the toast is shown.
            setNicknameQuery('');
            setNicknameSuggestions([]);
            setActiveSuggestionIndex(-1);
            await fetchTournaments();
        } finally {
            setAddingPlayerTournamentId(null);
        }
    };

    const handleLeaveTournament = async (tournament) => {
        if (!isLogged || !userNickName) {
            authCtx.setNotificationShown(true, 'Log in to leave a tournament.', 'warning', 4);
            return;
        }

        if (!canLeaveTournament(tournament)) {
            authCtx.setNotificationShown(true, 'You cannot leave this tournament now.', 'warning', 4);
            return;
        }

        if (
            !window.confirm(`Leave "${tournament.name}"? You can register again later if registration is still open.`)
        ) {
            return;
        }

        setLeavingTournamentId(tournament.id);
        try {
            await leaveTournament(tournament.id, userNickName);
            authCtx.setNotificationShown(true, 'You left the tournament.', 'success', 5);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not leave the tournament.', 'error', 5);
        } finally {
            setLeavingTournamentId(null);
        }
    };

    const resolveUserTwitchLogin = async (nickname) => {
        const userId = await lookForUserId(nickname);
        if (!userId) {
            return null;
        }

        const response = await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`);
        if (!response.ok) {
            return null;
        }

        const userData = await response.json();
        return extractTwitchLogin(userData?.twitch) || extractTwitchLogin(userData?.twitchDisplayName) || null;
    };

    const resolveCreatorUid = async (tournament) => {
        if (tournament?.createdByUid) {
            return tournament.createdByUid;
        }

        if (!tournament?.createdBy) {
            return null;
        }

        return lookForUserId(tournament.createdBy);
    };

    const handleRequestCommentator = async (tournament) => {
        const firebaseUid = getFirebaseUid();
        if (!isLogged || !userNickName || !firebaseUid) {
            authCtx.setNotificationShown(true, 'Log in with Twitch to request commentator access.', 'warning', 4);
            return;
        }

        const actionKey = `${tournament.id}:request`;
        setCommentatorActionKey(actionKey);
        try {
            const twitchLogin = await resolveUserTwitchLogin(userNickName);
            if (!twitchLogin) {
                authCtx.setNotificationShown(
                    true,
                    'Link your Twitch account by signing in with Twitch before applying.',
                    'warning',
                    5
                );
                return;
            }

            const creatorUid = await resolveCreatorUid(tournament);

            await requestTournamentCommentator(tournament.id, {
                firebaseUid,
                nickname: userNickName,
                twitchLogin,
                creatorUid,
                tournamentName: tournament.name
            });
            authCtx.setNotificationShown(true, 'Commentator request sent to the host profile.', 'success', 5);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not submit commentator request.', 'error', 5);
        } finally {
            setCommentatorActionKey(null);
        }
    };

    const handleWithdrawCommentatorRequest = async (tournament) => {
        const firebaseUid = getFirebaseUid();
        if (!firebaseUid) {
            return;
        }

        const actionKey = `${tournament.id}:withdraw`;
        setCommentatorActionKey(actionKey);
        try {
            const creatorUid = await resolveCreatorUid(tournament);
            await withdrawCommentatorRequest(tournament.id, firebaseUid, { creatorUid });
            authCtx.setNotificationShown(true, 'Commentator request withdrawn.', 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not withdraw commentator request.', 'error', 5);
        } finally {
            setCommentatorActionKey(null);
        }
    };

    const handleApproveCommentator = async (tournament, requestId, request) => {
        const actionKey = `${tournament.id}:approve:${requestId}`;
        setCommentatorActionKey(actionKey);
        try {
            const creatorUid = await resolveCreatorUid(tournament);
            await approveCommentatorRequest(tournament.id, requestId, request, getFirebaseUid(), { creatorUid });
            authCtx.setNotificationShown(true, `${request.name} approved as commentator.`, 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not approve commentator.', 'error', 5);
        } finally {
            setCommentatorActionKey(null);
        }
    };

    const handleRejectCommentator = async (tournament, requestId, requestName) => {
        const actionKey = `${tournament.id}:reject:${requestId}`;
        setCommentatorActionKey(actionKey);
        try {
            const creatorUid = await resolveCreatorUid(tournament);
            await rejectCommentatorRequest(tournament.id, requestId, { creatorUid });
            authCtx.setNotificationShown(true, `${requestName} request rejected.`, 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not reject commentator request.', 'error', 5);
        } finally {
            setCommentatorActionKey(null);
        }
    };

    const handleToggleCommentating = async (tournament, isCommentating) => {
        const firebaseUid = getFirebaseUid();
        const commentator = getApprovedCommentator(tournament, firebaseUid);
        if (!firebaseUid || !commentator) {
            return;
        }

        const actionKey = `${tournament.id}:commentating`;
        setCommentatorActionKey(actionKey);
        try {
            await setTournamentCommentating(tournament.id, firebaseUid, commentator, isCommentating);
            authCtx.setNotificationShown(
                true,
                isCommentating ? 'You are now listed as commentating this cup.' : 'Commentating stopped for this cup.',
                'success',
                4
            );
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not update commentating status.', 'error', 5);
        } finally {
            setCommentatorActionKey(null);
        }
    };

    const handleToggleBountyMode = async (tournament, enabled) => {
        const actionKey = `${tournament.id}:bounty-mode`;
        setRosterActionKey(actionKey);
        try {
            await setTournamentBountyMode(tournament.id, enabled);
            authCtx.setNotificationShown(
                true,
                enabled ? 'Headhunter bounty mode enabled.' : 'Headhunter bounty mode disabled.',
                'success',
                4
            );
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not update bounty mode.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleToggleParticipantBoss = async (tournament, playerKey, isBoss) => {
        const actionKey = `${tournament.id}:${playerKey}:boss`;
        setRosterActionKey(actionKey);
        try {
            await updateParticipantBountyFields(tournament.id, playerKey, { isBossTarget: isBoss });
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not update boss target.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleSetParticipantBountyLabel = async (tournament, playerKey, label) => {
        try {
            await updateParticipantBountyFields(tournament.id, playerKey, {
                isBossTarget: true,
                bountyLabel: label
            });
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not save bounty label.', 'error', 5);
        }
    };

    const handleConfirmParticipantSlot = async (tournament, playerKey) => {
        const actionKey = `${tournament.id}:${playerKey}:confirm`;
        setRosterActionKey(actionKey);
        try {
            await setParticipantSlotStatus(tournament.id, playerKey, PARTICIPANT_STATUS.CONFIRMED);
            authCtx.setNotificationShown(true, 'Player confirmed into the bracket.', 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not confirm player slot.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleDeclineWaitlistEntry = async (tournament, playerKey, playerName) => {
        if (!window.confirm(`Remove "${playerName}" from the waitlist for "${tournament.name}"?`)) {
            return;
        }
        const actionKey = `${tournament.id}:${playerKey}:decline`;
        setRosterActionKey(actionKey);
        try {
            await kickPlayerFromTournament(tournament.id, playerKey);
            authCtx.setNotificationShown(true, `${playerName} was removed from the waitlist.`, 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not remove waitlist entry.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleDemoteConfirmedParticipant = async (tournament, playerKey) => {
        const actionKey = `${tournament.id}:${playerKey}:demote`;
        setRosterActionKey(actionKey);
        try {
            await setParticipantSlotStatus(tournament.id, playerKey, PARTICIPANT_STATUS.PENDING);
            authCtx.setNotificationShown(true, 'Player moved back to the waitlist.', 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not move player to the waitlist.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleClearUnconfirmedParticipants = async (tournament) => {
        const pendingCount = countPendingBracketParticipants(getTournamentPlayersObject(tournament));
        if (pendingCount === 0) {
            return;
        }

        const confirmed = window.confirm(
            `Remove all ${pendingCount} unconfirmed waitlist ${pendingCount === 1 ? 'player' : 'players'} from "${tournament.name}" before bracket start?`
        );
        if (!confirmed) {
            return;
        }

        const actionKey = `${tournament.id}:clear`;
        setRosterActionKey(actionKey);
        try {
            const result = await clearPendingParticipants(tournament.id);
            authCtx.setNotificationShown(
                true,
                `Removed ${result.removed} unconfirmed ${result.removed === 1 ? 'player' : 'players'}.`,
                'success',
                4
            );
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not clear unconfirmed players.', 'error', 5);
        } finally {
            setRosterActionKey(null);
        }
    };

    const handleKickPlayer = async (tournament, playerKey, playerName) => {
        if (!canKickTournamentPlayer(tournament, { isAdmin, userNickName })) {
            return;
        }

        if (!window.confirm(`Remove "${playerName}" from "${tournament.name}"?`)) {
            return;
        }

        const kickId = `${tournament.id}:${playerKey}`;
        setKickingPlayerKey(kickId);
        try {
            await kickPlayerFromTournament(tournament.id, playerKey);
            authCtx.setNotificationShown(true, `${playerName} was removed from the tournament.`, 'success', 4);
            await fetchTournaments();
        } catch (error) {
            authCtx.setNotificationShown(true, error.message || 'Could not remove the player.', 'error', 5);
        } finally {
            setKickingPlayerKey(null);
        }
    };

    const handleSelfRegister = async (tournament) => {
        if (!isLogged || !userNickName) {
            authCtx.setNotificationShown(true, 'Log in to register for a tournament.', 'warning', 4);
            return;
        }

        if (!isRegistrationOpen(tournament.status)) {
            authCtx.setNotificationShown(true, 'Registration is closed for this tournament.', 'warning', 4);
            return;
        }

        await addUserTournament(tournament.id, userNickName, tournament.players || {}, tournament.maxPlayers);
    };

    const handleSelfRegisterDoubles = async (tournament, { teamName, partnerNickname }) => {
        await addUserTournament(tournament.id, userNickName, tournament.players || {}, tournament.maxPlayers, {
            teamName,
            partnerNickname
        });
    };

    const requestSelfRegister = (tournament) => {
        if (!isLogged || !userNickName) {
            authCtx.setNotificationShown(true, 'Log in to register for a tournament.', 'warning', 4);
            return;
        }

        if (!isRegistrationOpen(tournament.status)) {
            authCtx.setNotificationShown(true, 'Registration is closed for this tournament.', 'warning', 4);
            return;
        }

        if (
            getTournamentMatcherinoUrl(tournament) ||
            getTournamentMinRating(tournament) ||
            isDoublesTournament(tournament)
        ) {
            setRegistrationModalTournament(tournament);
            return;
        }

        handleSelfRegister(tournament);
    };

    const confirmRegistrationModal = async (registrationExtras = {}) => {
        const tournament = registrationModalTournament;
        if (!tournament) {
            return;
        }

        if (isDoublesTournament(tournament)) {
            await handleSelfRegisterDoubles(tournament, registrationExtras);
        } else {
            await handleSelfRegister(tournament);
        }
        setRegistrationModalTournament(null);
    };

    const hotaRatingLookupReady = hotaRatingLeaderboard !== null;

    const registrationModalRatingEligibility =
        registrationModalTournament && userNickName && hotaRatingLookupReady
            ? evaluateTournamentRatingEligibility(registrationModalTournament, userNickName, hotaRatingLeaderboard)
            : null;

    const registrationModalNode = registrationModalTournament ? (
        <TournamentRegistrationModal
            tournament={registrationModalTournament}
            registering={addingPlayerTournamentId === registrationModalTournament.id}
            ratingEligibility={registrationModalRatingEligibility}
            ratingLookupReady={hotaRatingLookupReady}
            onClose={() => setRegistrationModalTournament(null)}
            onConfirm={confirmRegistrationModal}
        />
    ) : null;

    const canShowSelfRegister = (tournament) => {
        const players = getTournamentPlayersObject(tournament);
        const confirmedCount = countConfirmedBracketParticipants(players);
        const usesWaitlist = tournamentRequiresHostConfirmation(tournament);
        const hasCapacity = usesWaitlist || confirmedCount < tournament.maxPlayers;

        return (
            isLogged &&
            isRegistrationOpen(tournament.status) &&
            hasCapacity &&
            !checkRegisterUser(userNickName, players)
        );
    };

    const confirmWindow = (message) => {
        const response = window.confirm(message);
        if (response) {
            console.log('YES');
        } else {
            console.log('NO');
        }
        return response;
    };

    const fillTournamentWithRandomPlayers = async (tourId, currentTournamentPlayers, maxPlayers) => {
        if (fillingRandomTournamentId === tourId) {
            return;
        }

        setFillingRandomTournamentId(tourId);

        try {
            // Get all users from database
            const usersResponse = await authFetch(`${FIREBASE_DATABASE_URL}/users.json`);
            const allUsers = await usersResponse.json();

            if (!allUsers) {
                alert('No users found in database');
                return;
            }

            // Get current tournament players
            const currentPlayerNames = Object.values(currentTournamentPlayers)
                .filter((player) => player !== null)
                .map((player) => player.name);

            console.log('Current tournament players:', currentPlayerNames);
            console.log('All users in database:', allUsers);

            // Filter eligible users: not in tournament and have at least 1 game played
            const eligibleUsers = Object.entries(allUsers)
                .filter(([, user]) => {
                    if (!user || !user.enteredNickname) {
                        return false;
                    }

                    // Check if already in tournament
                    if (currentPlayerNames.includes(user.enteredNickname)) {
                        return false;
                    }

                    // Check if has at least 1 game played
                    console.log('User games user:', user);
                    const totalGames = user.gamesPlayed?.heroes3?.total || 0;
                    return totalGames >= 1;
                })
                .map(([, user]) => ({
                    name: user.enteredNickname,
                    stars: user.stars || 0,
                    ratings: user.ratings || '0',
                    gamesPlayed: user.gamesPlayed
                }));

            if (eligibleUsers.length === 0) {
                alert('No eligible players found (must have at least 1 game played and not already in tournament)');
                return;
            }

            // Calculate how many players we need to add
            const spotsToFill = maxPlayers - Object.keys(currentTournamentPlayers).length;

            if (spotsToFill <= 0) {
                alert('Tournament is already full');
                return;
            }

            const playersToAdd = Math.min(spotsToFill, eligibleUsers.length);

            const confirm = confirmWindow(
                `Found ${eligibleUsers.length} eligible players.\nAdd ${playersToAdd} random players to fill the tournament?`
            );

            if (!confirm) {
                return;
            }

            // Shuffle and select random players
            const shuffled = [...eligibleUsers].sort(() => Math.random() - 0.5);
            const selectedPlayers = shuffled.slice(0, playersToAdd);
            const tournamentDataForFill = await getTournamentData(tourId);
            const hostFillRegistrationFields = buildParticipantRegistrationFields(tournamentDataForFill, {
                privilegedRegistration: true
            });

            // Add each selected player
            for (const player of selectedPlayers) {
                const lastRating = parseFloat(player.ratings.split(',').pop().trim()).toFixed(2);
                const placeInLeaderboard = await fetchLeaderboard(player);

                const displayName = resolveDemoCupPlayerDisplayName(tournamentDataForFill, player.name);

                const userData = {
                    name: displayName,
                    stars: player.stars,
                    ratings: lastRating,
                    placeInLeaderboard: placeInLeaderboard,
                    ...hostFillRegistrationFields,
                    registeredAt: new Date().toISOString()
                };

                // Add to tournament
                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tourId}/players/.json`, {
                    method: 'POST',
                    body: JSON.stringify(userData),
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });

                // Check if tournament has prepared bracket and substitute TBD
                const tournamentData = await getTournamentData(tourId);
                if (tournamentData.preparedBracket) {
                    await substituteTBDPlayer({ name: displayName }, tourId, player.stars, lastRating);
                }
            }

            // Check if tournament is now full and update status
            const newPlayerCount = Object.keys(currentTournamentPlayers).length + playersToAdd;
            console.log('newPlayerCount: ' + newPlayerCount);
            console.log('maxPlayers: ' + maxPlayers);
            console.log('maxPlayers type:', typeof maxPlayers);
            console.log('Comparison result:', newPlayerCount === maxPlayers);
            console.log('Comparison result (number):', newPlayerCount === +maxPlayers);

            if (newPlayerCount === +maxPlayers) {
                console.log('Updating status to Registration finished!');
                const statusResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tourId}/status.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify('Registration finished!'),
                        headers: {
                            'Content-Type': 'application/json'
                        }
                    }
                );
                console.log('Status update response:', statusResponse.ok, statusResponse.status);
                if (statusResponse.ok) {
                    console.log('Status successfully updated to Registration finished!');
                } else {
                    console.error('Failed to update status:', await statusResponse.text());
                }
                alert(`Successfully added ${playersToAdd} players! Tournament is now full and ready to start.`);
            } else {
                alert(`Successfully added ${playersToAdd} players to the tournament!`);
            }
            window.location.reload();
        } catch (error) {
            console.error('Error filling tournament with random players:', error);
            alert('Error adding players to tournament');
        } finally {
            setFillingRandomTournamentId(null);
        }
    };

    const closeTournamentView = () => {
        setShowDetails(false);
        setShowLiveDraw(false);
        setSpinningWheelMode('kickoff');
        const status = searchParams.get('status');
        navigate(status ? `/tournaments/homm3?status=${encodeURIComponent(status)}` : '/tournaments/homm3');
    };

    const hubTab = parseTournamentHubTab(searchParams.get('tab'));
    const handleHubTabChange = (tabId) => {
        setSearchParams(setTournamentHubTabParam(searchParams, tabId), { replace: true });
    };

    const closeModalHandler = closeTournamentView;

    const handleDeleteTournament = async (tournament) => {
        if (isTournamentDeleteBlocked(tournament)) {
            return;
        }

        const registeredCount = Object.values(tournament.players || {}).filter(
            (player) => player?.name && player.name.trim() !== ''
        ).length;

        let confirmMessage = `Delete "${tournament.name}" permanently? This cannot be undone.`;

        if (registeredCount > 0) {
            confirmMessage += `\n\n${registeredCount} registered player(s) will be removed.`;
        }

        if (!window.confirm(confirmMessage)) {
            return;
        }

        setDeletingTournamentId(tournament.id);

        try {
            const response = await deleteTournament(tournament.id);

            if (!response.ok) {
                throw new Error('Delete failed');
            }

            if (clickedId === tournament.id) {
                closeModalHandler();
                setClickedId([]);
            }

            await fetchTournaments();
            authCtx.setNotificationShown(true, `Tournament "${tournament.name}" deleted.`, 'success', 4);
        } catch (error) {
            console.error('Error deleting tournament:', error);
            authCtx.setNotificationShown(true, 'Failed to delete tournament.', 'error', 5);
        } finally {
            setDeletingTournamentId(null);
        }
    };

    const handleStartLeague = async (leagueTournamentId) => {
        if (!window.confirm('Generate league schedule and start the tournament?')) {
            return;
        }
        try {
            const response = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${leagueTournamentId}/.json`
            );
            if (!response.ok) {
                throw new Error('Failed to fetch tournament data');
            }
            const tournamentData = await response.json();

            let playersObj = tournamentData.players || {};
            try {
                const freezeResult = await refreshAndFreezeTournamentStars(leagueTournamentId, playersObj, {
                    recalculate: true,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = freezeResult.players;
            } catch (freezeError) {
                console.error('Error freezing league stars:', freezeError);
                alert('Error freezing tournament stars: ' + freezeError.message);
                return;
            }

            const rawGameType = tournamentData.tournamentPlayoffGames || 'bo-1';
            const gameType =
                rawGameType === 'BO-5' || rawGameType === 'bo-5' || rawGameType === '5'
                    ? 'bo-5'
                    : rawGameType === 'BO-3' || rawGameType === 'bo-3' || rawGameType === '3'
                      ? 'bo-3'
                      : rawGameType === 'BO-2' || rawGameType === 'bo-2' || rawGameType === '2'
                        ? 'bo-2'
                        : 'bo-1';
            const numGames = gameType === 'bo-5' ? 5 : gameType === 'bo-3' ? 3 : gameType === 'bo-2' ? 2 : 1;

            const rosterCheck = validateBracketStartRoster(tournamentData, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }
            const playerList = getBracketGenerationPlayerList(playersObj);

            // Generate all round-robin pairs (N*(N-1)/2)
            // Pre-compute round assignments via circle method
            const buildLeagueRoundMap = (players) => {
                const list = players.length % 2 !== 0 ? [...players, null] : [...players];
                const size = list.length;
                const map = {};
                for (let r = 0; r < size - 1; r++) {
                    const rotation = [list[0]];
                    for (let i = 0; i < size - 1; i++) {
                        rotation.push(list[1 + ((i + r) % (size - 1))]);
                    }
                    for (let i = 0; i < size / 2; i++) {
                        const p1 = rotation[i];
                        const p2 = rotation[size - 1 - i];
                        if (p1 !== null && p2 !== null) {
                            map[`${p1.name}|${p2.name}`] = r + 1;
                            map[`${p2.name}|${p1.name}`] = r + 1;
                        }
                    }
                }
                return map;
            };
            const leagueRoundMap = buildLeagueRoundMap(playerList);
            const leaguePairs = [];
            for (let i = 0; i < playerList.length; i++) {
                for (let j = i + 1; j < playerList.length; j++) {
                    const p1 = playerList[i];
                    const p2 = playerList[j];
                    const getRating = (p) =>
                        p.ratings
                            ? typeof p.ratings === 'string' && p.ratings.includes(',')
                                ? p.ratings.split(',').pop().trim()
                                : String(p.ratings)
                            : '0';
                    const games = Array.from({ length: numGames }, (_, idx) => ({
                        castle1: '',
                        castle2: '',
                        castleWinner: '',
                        gameId: idx,
                        gameStatus: 'Not Started',
                        gameWinner: '',
                        color1: 'red',
                        color2: 'blue',
                        gold1: 0,
                        gold2: 0,
                        restart1_111: 0,
                        restart1_112: 0,
                        restart2_111: 0,
                        restart2_112: 0
                    }));
                    leaguePairs.push({
                        gameStatus: 'Not Started',
                        games,
                        ratings1: getRating(p1),
                        ratings2: getRating(p2),
                        round: leagueRoundMap[`${p1.name}|${p2.name}`] || 1,
                        score1: 0,
                        score2: 0,
                        stage: 'League',
                        stars1: getTournamentEntryStars(p1.stars),
                        stars2: getTournamentEntryStars(p2.stars),
                        team1: p1.name,
                        team2: p2.name,
                        type: gameType,
                        winner: null,
                        color1: 'red',
                        color2: 'blue'
                    });
                }
            }

            // Save as single-stage bracket (playoffPairs[0]) + update status
            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${leagueTournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify([leaguePairs]),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save league pairs');
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${leagueTournamentId}/status.json`, {
                method: 'PUT',
                body: JSON.stringify('Started!'),
                headers: { 'Content-Type': 'application/json' }
            });

            alert(`League started! Generated ${leaguePairs.length} matches.`);
            window.location.reload();
        } catch (error) {
            console.error('Error starting league:', error);
            alert('Error starting league: ' + error.message);
        }
    };

    const handleStartSwiss = async (swissTournamentId) => {
        const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/.json`);
        if (!response.ok) {
            alert('Failed to fetch tournament data');
            return;
        }

        const tournamentData = await response.json();
        const isCsSwiss = tournamentData.type === 'cs-swiss';
        const confirmText = isCsSwiss
            ? 'Generate CS Swiss round 1 and start the tournament? Players qualify at 3 wins and are eliminated at 3 losses.'
            : 'Generate Swiss round 1 and start the tournament?';

        if (!window.confirm(confirmText)) {
            return;
        }

        try {
            let playersObj = tournamentData.players || {};
            try {
                const freezeResult = await refreshAndFreezeTournamentStars(swissTournamentId, playersObj, {
                    recalculate: true,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = freezeResult.players;
            } catch (freezeError) {
                console.error('Error freezing Swiss stars:', freezeError);
                alert('Error freezing tournament stars: ' + freezeError.message);
                return;
            }

            const gameType = normalizeGameType(tournamentData.tournamentPlayoffGames || 'bo-1');
            const rosterCheck = validateBracketStartRoster(tournamentData, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }
            const playerList = getBracketGenerationPlayerList(playersObj);

            const swissPairs = generateSwissRound1Pairings(playerList, gameType);
            const totalRounds = isCsSwiss ? 5 : calculateSwissTotalRounds(playerList.length);

            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify([swissPairs]),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save Swiss pairings');
            }

            await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissCurrentRound.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(1),
                    headers: { 'Content-Type': 'application/json' }
                }
            );

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissTotalRounds.json`, {
                method: 'PUT',
                body: JSON.stringify(totalRounds),
                headers: { 'Content-Type': 'application/json' }
            });

            await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissRoundDeadlines/1.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(createSwissRoundDeadline()),
                    headers: { 'Content-Type': 'application/json' }
                }
            );

            if (isCsSwiss) {
                await Promise.all([
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissMode.json`, {
                        method: 'PUT',
                        body: JSON.stringify('cs-to-playoffs'),
                        headers: { 'Content-Type': 'application/json' }
                    }),
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissPhase.json`, {
                        method: 'PUT',
                        body: JSON.stringify('swiss'),
                        headers: { 'Content-Type': 'application/json' }
                    }),
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissWinTarget.json`, {
                        method: 'PUT',
                        body: JSON.stringify(CS_SWISS_WIN_TARGET),
                        headers: { 'Content-Type': 'application/json' }
                    }),
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/swissLossLimit.json`, {
                        method: 'PUT',
                        body: JSON.stringify(CS_SWISS_LOSS_LIMIT),
                        headers: { 'Content-Type': 'application/json' }
                    })
                ]);
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${swissTournamentId}/status.json`, {
                method: 'PUT',
                body: JSON.stringify('Started!'),
                headers: { 'Content-Type': 'application/json' }
            });

            alert(
                isCsSwiss
                    ? `CS Swiss started! Round 1 — ${swissPairs.length} matches.`
                    : `Swiss started! Round 1 of ${totalRounds} — ${swissPairs.length} matches.`
            );
            window.location.reload();
        } catch (error) {
            console.error('Error starting Swiss tournament:', error);
            alert('Error starting Swiss: ' + error.message);
        }
    };

    const persistChampionsLeagueGroupStage = async (
        championsTournamentId,
        groups,
        groupPairs,
        groupCount,
        tournamentType
    ) => {
        const isTwoGroup = isChampionsLeagueTwoGroupType(tournamentType);
        const bracketRes = await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${championsTournamentId}/bracket/playoffPairs.json`,
            {
                method: 'PUT',
                body: JSON.stringify([groupPairs]),
                headers: { 'Content-Type': 'application/json' }
            }
        );
        if (!bracketRes.ok) {
            throw new Error('Failed to save group stage matches');
        }

        await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${championsTournamentId}/groups.json`, {
            method: 'PUT',
            body: JSON.stringify(groups),
            headers: { 'Content-Type': 'application/json' }
        });

        await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${championsTournamentId}/championsLeaguePhase.json`,
            {
                method: 'PUT',
                body: JSON.stringify(isTwoGroup ? 'group1' : 'group'),
                headers: { 'Content-Type': 'application/json' }
            }
        );

        await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${championsTournamentId}/status.json`, {
            method: 'PUT',
            body: JSON.stringify('Started!'),
            headers: { 'Content-Type': 'application/json' }
        });

        alert(
            isTwoGroup
                ? `Champions League started! First group stage — ${groupCount} groups of 4, ${groupPairs.length} matches. Top 2 per group advance to the second group stage.`
                : `Champions League started! ${groupCount} groups of 4 — ${groupPairs.length} group matches. Top 2 per group advance.`
        );
        setShowLiveDraw(false);
        setSpinningWheelMode('kickoff');
        window.location.reload();
    };

    const handleStartChampionsLeague = async (championsTournamentId, options = {}) => {
        if (!options.skipConfirm && !window.confirm('Draw groups and start the Champions League group stage?')) {
            return;
        }

        try {
            const response = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${championsTournamentId}/.json`
            );
            if (!response.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await response.json();
            let playersObj = tournamentData.players || {};
            try {
                const freezeResult = await refreshAndFreezeTournamentStars(championsTournamentId, playersObj, {
                    recalculate: true,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = freezeResult.players;
            } catch (freezeError) {
                console.error('Error freezing Champions League stars:', freezeError);
                alert('Error freezing tournament stars: ' + freezeError.message);
                return;
            }

            const rosterCheck = validateBracketStartRoster(tournamentData, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }
            const playerList = getBracketGenerationPlayerList(playersObj);

            const prepared = prepareChampionsLeagueGroupStage(playerList, tournamentData, options);
            if (!prepared.validation.valid) {
                alert(prepared.validation.message);
                return;
            }

            await persistChampionsLeagueGroupStage(
                championsTournamentId,
                prepared.groups,
                prepared.groupPairs,
                prepared.groupCount,
                tournamentData.type
            );
        } catch (error) {
            console.error('Error starting Champions League:', error);
            alert('Error starting Champions League: ' + error.message);
        }
    };

    const handleStartChampionsLeagueFromWheel = async (drawResult) => {
        try {
            const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/.json`);
            if (!response.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await response.json();
            let playersObj = tournamentData.players || {};
            try {
                const freezeResult = await refreshAndFreezeTournamentStars(clickedId, playersObj, {
                    recalculate: true,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = freezeResult.players;
            } catch (freezeError) {
                console.error('Error freezing Champions League stars:', freezeError);
                alert('Error freezing tournament stars: ' + freezeError.message);
                return;
            }

            const rosterCheck = validateBracketStartRoster(tournamentData, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }
            const playerList = getBracketGenerationPlayerList(playersObj);
            const prepared = isGroupDrawGridComplete(drawResult)
                ? prepareChampionsLeagueFromDrawGrid(drawResult, tournamentData, playerList)
                : prepareChampionsLeagueGroupStage(orderPlayersFromWheelPairs(drawResult, playerList), tournamentData, {
                      shuffle: false
                  });

            if (!prepared.validation.valid) {
                alert(prepared.validation.message);
                return;
            }

            await persistChampionsLeagueGroupStage(
                clickedId,
                prepared.groups,
                prepared.groupPairs,
                prepared.groupCount,
                tournamentData.type
            );
        } catch (error) {
            console.error('Error starting Champions League from wheel:', error);
            alert('Error starting Champions League: ' + error.message);
        }
    };

    const handleStartTournament = async (preBracketPairs) => {
        // This will be called when spinning wheel completes
        if (spinningWheelMode === 'champions-league') {
            await handleStartChampionsLeagueFromWheel(preBracketPairs);
            return;
        }

        const isBracketComplete = preBracketPairs.every((pair) => pair[0] !== 'TBD' && pair[1] !== 'TBD');

        if (!isBracketComplete) {
            console.error('Bracket is not complete. Please fill all slots.');
            alert('Bracket is not complete. Please fill all slots.');
            return;
        }

        try {
            // Get tournament data
            const tournamentResponseGET = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/.json`,
                {
                    method: 'GET'
                }
            );

            if (!tournamentResponseGET.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await tournamentResponseGET.json();
            let players = tournamentData.players || {};

            const rosterCheck = validateBracketStartRoster(tournamentData, players);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }

            try {
                const freezeResult = await refreshAndFreezeTournamentStars(clickedId, players, {
                    recalculate: true,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                players = freezeResult.players;
            } catch (freezeError) {
                console.error('Error freezing tournament stars:', freezeError);
                alert('Error freezing tournament stars: ' + freezeError.message);
                return;
            }

            const maxPlayers = tournamentData.maxPlayers;
            const useLoserBracket = tournamentData.loserBracket === true;
            const tournamentPlayoffGamesRaw = tournamentData.tournamentPlayoffGames || 'bo-1';
            const gameType = normalizeMatchType(tournamentPlayoffGamesRaw);
            const gameTypeFinal = normalizeMatchType(
                tournamentData.tournamentPlayoffGamesFinal || tournamentPlayoffGamesRaw
            );
            const gameTypeThirdPlace = normalizeMatchType(
                tournamentData.tournamentPlayoffGamesThirdPlace || tournamentPlayoffGamesRaw
            );

            const getNumGames = (type) => (type === 'bo-5' ? 5 : type === 'bo-3' ? 3 : 1);
            const getGameTypeForStage = (stageName) => {
                if (stageName === 'Final') {
                    return gameTypeFinal;
                }
                if (stageName === 'Third Place') {
                    return gameTypeThirdPlace;
                }
                return gameType;
            };

            if (useLoserBracket) {
                const orderedPlayers = preBracketPairs.flat().map((playerName) => {
                    const player = Object.values(players).find((entry) => entry.name === playerName);
                    return (
                        player || {
                            name: playerName,
                            ratings: '0',
                            stars: 0
                        }
                    );
                });

                const fullBracketStructure = createDoubleElimPlayoffPairs(
                    tournamentData.tournamentPlayoffGames || '1',
                    tournamentData.tournamentPlayoffGamesFinal || tournamentData.tournamentPlayoffGames || '1',
                    orderedPlayers,
                    maxPlayers
                );

                const bracketResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/bracket/playoffPairs.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(fullBracketStructure),
                        headers: {
                            'Content-Type': 'application/json'
                        }
                    }
                );

                if (!bracketResponse.ok) {
                    throw new Error('Failed to update tournament bracket');
                }

                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/stageLabels.json`, {
                    method: 'PUT',
                    body: JSON.stringify(getDoubleElimStageLabels(maxPlayers)),
                    headers: { 'Content-Type': 'application/json' }
                });

                const statusResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/status.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify('Started!'),
                        headers: { 'Content-Type': 'application/json' }
                    }
                );

                if (!statusResponse.ok) {
                    throw new Error('Failed to update tournament status');
                }

                setShowLiveDraw(false);
                window.location.reload();
                return;
            }

            // Calculate stage labels based on maxPlayers
            let currentStageLabels = [];
            if (+maxPlayers === 4) {
                currentStageLabels = ['Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 8) {
                currentStageLabels = ['Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 16) {
                currentStageLabels = ['1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 32) {
                currentStageLabels = ['1/16 Final', '1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 64) {
                currentStageLabels = [
                    '1/32 Final',
                    '1/16 Final',
                    '1/8 Final',
                    'Quarter-final',
                    'Semi-final',
                    'Third Place',
                    'Final'
                ];
            }

            // Determine number of games for first stage
            const numGames = getNumGames(gameType);

            // Format bracket pairs with player data
            const formattedBracket = preBracketPairs.map((pair) => {
                const player1 = Object.values(players).find((p) => p.name === pair[0]);
                const player2 = Object.values(players).find((p) => p.name === pair[1]);

                // Get the latest ratings as strings
                const ratings1 = player1?.ratings
                    ? typeof player1.ratings === 'string' && player1.ratings.includes(',')
                        ? player1.ratings.split(',').pop().trim()
                        : String(player1.ratings)
                    : '0';

                const ratings2 = player2?.ratings
                    ? typeof player2.ratings === 'string' && player2.ratings.includes(',')
                        ? player2.ratings.split(',').pop().trim()
                        : String(player2.ratings)
                    : '0';

                // Create games array
                const games = Array.from({ length: numGames }, (_, index) => ({
                    castle1: '',
                    castle2: '',
                    castleWinner: '',
                    gameId: index,
                    gameStatus: 'Not Started',
                    gameWinner: '',
                    color1: 'red',
                    color2: 'blue',
                    gold1: 0,
                    gold2: 0,
                    restart1_111: 0,
                    restart1_112: 0,
                    restart2_111: 0,
                    restart2_112: 0
                }));

                return {
                    gameStatus: 'Not Started',
                    games: games,
                    ratings1: ratings1,
                    ratings2: ratings2,
                    score1: 0,
                    score2: 0,
                    stage: currentStageLabels[0] || 'Quarter-final',
                    stars1: getTournamentEntryStars(player1?.stars),
                    stars2: getTournamentEntryStars(player2?.stars),
                    team1: pair[0],
                    team2: pair[1],
                    type: getGameTypeForStage(currentStageLabels[0] || 'Quarter-final'),
                    winner: null,
                    color1: 'red',
                    color2: 'blue'
                };
            });

            // Create the full bracket structure with all stages
            const fullBracketStructure = [formattedBracket]; // Stage 0

            // Add empty stages for Semi-final, Third Place, and Final
            for (let i = 1; i < currentStageLabels.length; i++) {
                const stageGames = [];
                let pairsInStage;

                // Determine number of pairs based on stage
                const stageName = currentStageLabels[i];
                if (stageName === 'Semi-final') {
                    pairsInStage = 2;
                } else if (stageName === 'Third Place' || stageName === 'Final') {
                    pairsInStage = 1;
                } else if (stageName === 'Quarter-final') {
                    pairsInStage = 4;
                } else if (stageName === '1/8 Final') {
                    pairsInStage = 8;
                } else if (stageName === '1/16 Final') {
                    pairsInStage = 16;
                } else {
                    pairsInStage = 1;
                }

                for (let j = 0; j < pairsInStage; j++) {
                    const stageGameType = getGameTypeForStage(stageName);
                    const stageNumGames = getNumGames(stageGameType);
                    const emptyGames = Array.from({ length: stageNumGames }, (_, index) => ({
                        castle1: '',
                        castle2: '',
                        castleWinner: '',
                        gameId: index,
                        gameStatus: 'Not Started',
                        gameWinner: '',
                        color1: 'red',
                        color2: 'blue',
                        gold1: 0,
                        gold2: 0,
                        restart1_111: 0,
                        restart1_112: 0,
                        restart2_111: 0,
                        restart2_112: 0
                    }));

                    stageGames.push({
                        gameStatus: 'Not Started',
                        games: emptyGames,
                        ratings1: null,
                        ratings2: null,
                        score1: 0,
                        score2: 0,
                        stage: currentStageLabels[i],
                        stars1: null,
                        stars2: null,
                        team1: 'TBD',
                        team2: 'TBD',
                        type: stageGameType,
                        winner: null,
                        color1: 'red',
                        color2: 'blue'
                    });
                }

                fullBracketStructure.push(stageGames);
            }

            console.log('Full bracket structure to be posted:', fullBracketStructure);

            // Post the bracket structure to the database
            const bracketResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(fullBracketStructure),
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            if (!bracketResponse.ok) {
                throw new Error('Failed to update tournament bracket');
            }

            console.log('Tournament Bracket Updated successfully!');

            // Update tournament status to "Started!"
            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${clickedId}/status.json`, {
                method: 'PUT',
                body: JSON.stringify('Started!'),
                headers: {
                    'Content-Type': 'application/json'
                }
            });
            console.log('Tournament status updated to Started!');

            // Snapshot leaderboard rankings at the start of the tournament
            try {
                const snapshotResult = await snapshotLeaderboardRanks();
                if (snapshotResult.success) {
                    console.log(
                        `Leaderboard snapshot taken at tournament start: ${snapshotResult.successCount} players, ${snapshotResult.errorCount} errors`
                    );
                } else {
                    console.error('Failed to snapshot leaderboard at tournament start:', snapshotResult.error);
                }
            } catch (error) {
                console.error('Error during leaderboard snapshot at tournament start:', error);
            }

            // Close spinning wheel and reload to show bracket
            setShowLiveDraw(false);
            window.location.reload();
        } catch (error) {
            console.error('Error updating tournament status:', error);
            alert('Error starting tournament');
        }
    };

    const substituteTBDPlayer = async (user, tournamentInternalId, playerStars, playerRatings) => {
        // Find the index of the first occurrence of 'TBD' team in the array
        const firstStagePairsResponse = await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentInternalId}/bracket/playoffPairs/0.json`
        );

        const data = await firstStagePairsResponse.json();

        if (data) {
            const indexes = data.reduce((acc, pair, idx) => {
                if (pair.team1 === 'TBD') {
                    acc.push({ index: idx, team: 'team1' });
                }
                if (pair.team2 === 'TBD') {
                    acc.push({ index: idx, team: 'team2' });
                }
                return acc;
            }, []);

            if (indexes.length > 0) {
                // Loop through all found indexes and substitute 'TBD' with the user
                const randomIndex = Math.floor(Math.random() * indexes.length);
                const { index, team } = indexes[randomIndex];

                // Substitute 'TBD' with the user at the randomly selected index
                if (team === 'team1') {
                    data[index].team1 = user.name;
                    data[index].stars1 = playerStars;
                    data[index].ratings1 = playerRatings;
                } else {
                    data[index].team2 = user.name;
                    data[index].stars2 = playerStars;
                    data[index].ratings2 = playerRatings;
                }

                try {
                    const response = await authFetch(
                        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentInternalId}/bracket/playoffPairs/0.json`,
                        {
                            method: 'PUT',
                            body: JSON.stringify(data),
                            headers: {
                                'Content-Type': 'application/json'
                            }
                        }
                    );

                    if (response.ok) {
                        console.log('Pairs posted to Firebase successfully');

                        // retrieveWinnersFromDatabase();
                    } else {
                        console.log('Failed to post pairs to Firebase');
                    }
                } catch (e) {
                    console.error(e.message);
                }
            } else {
                // If 'TBD' team is not found, handle the case (e.g., display a message)
                console.log('No TBD team found in firstStagePairs.');
            }
        } else {
            console.log(`No data found for tournament ID: ${tournamentInternalId}`);
        }
    };

    // const showDetailsHandler = (tournament) => {
    //     setSelectedTournament(tournament);
    //     setShowDetails(true);
    // };

    const showDetailsHandler = async (
        currentTournamentStatus,
        currentTournamentWinnersObject,
        currentTournamentId,
        tournament = null
    ) => {
        // console.log('currentTournamentWinner', currentTournamentWinnersObject);

        setClickedId(currentTournamentId);
        setTournamentStatus(currentTournamentStatus);
        setTournamentWinners(currentTournamentWinnersObject);

        // Check if this is a "Registration finished!" status and tournament has randomBracket enabled
        if (currentTournamentStatus === 'Registration finished!' && tournament && usesSpinningWheel(tournament)) {
            setClickedId(currentTournamentId);
            setTournamentPlayers(getConfirmedBracketParticipantsObject(tournament.players || {}));
            setSpinningWheelMode(isChampionsLeagueType(tournament.type) ? 'champions-league' : 'kickoff');
            setShowLiveDraw(true);
            navigate(`/tournaments/homm3/${currentTournamentId}`);
        } else {
            // Manual open — drop stale report deep-link params so View league/bracket
            // does not immediately pop the report dialog again
            const next = new URLSearchParams(searchParams);
            if (next.has('report') || next.has('game')) {
                next.delete('report');
                next.delete('game');
                setSearchParams(next, { replace: true });
            }
            navigate(`/tournaments/homm3/${currentTournamentId}`);
        }
    };

    const isVisibleTournamentForUser = (tournament) => {
        if (!includeDemo && isDemoTournament(tournament, tournament?.id)) {
            return false;
        }
        if (!isAdmin && !isPublicTournament(tournament)) {
            return false;
        }
        if (!isAdmin && tournament.status === 'Pending funding') {
            const ownPendingFunding =
                tournament.status === 'Pending funding' && isTournamentCreator(tournament, userNickName);
            if (!ownPendingFunding) {
                return false;
            }
        }
        return true;
    };

    const listFilterContext = {
        isAdmin,
        includeDemo,
        userNickName,
        isPublicTournament,
        isTournamentCreator
    };

    const visibleTournaments = tournaments.filter((tournament) => isVisibleTournamentForUser(tournament));
    const archiveYears = useMemo(() => collectArchiveYears(visibleTournaments), [visibleTournaments]);

    const metaTournament =
        tournamentId && tournaments.length > 0
            ? tournaments.find((item) => item.id === tournamentId) || null
            : null;

    useDocumentMeta(
        metaTournament
            ? {
                  title: `${metaTournament.name} — Heroes 3 Bracket, Prize Pool & Stats | Konoplay`,
                  description: `Bracket, roster, Matcherino prize pool, and match stats for ${metaTournament.name} on Konoplay.`,
                  path: `/tournaments/homm3/${metaTournament.id}`
              }
            : tournamentId
              ? {}
              : {
                    title: 'Heroes III Tournaments | Konoplay',
                    description:
                        'Browse open cups, live brackets, and archived Heroes III tournaments with Matcherino prize pools.',
                    path: '/tournaments/homm3'
                }
    );

    const filteredTournaments = filterTournaments(
        visibleTournaments,
        listFilters,
        matcherinoBountyByUrl,
        listFilterContext
    );

    const hasTournamentsForFilter = (filter) =>
        tournaments.some(
            (tournament) =>
                isVisibleTournamentForUser(tournament) &&
                matchesTournamentStatusFilter(tournament, filter, listFilterContext)
        );

    const emptyStateCopy = {
        registration: {
            title: 'No tournaments are open for registration right now.',
            text: 'Some tournaments may have finished registration or already moved into play.'
        },
        started: {
            title: 'No tournaments are in progress right now.',
            text: 'You can check tournaments that are open for registration, ready to start, or already finished.'
        }
    };

    const emptyStateActions = [
        { filter: 'registration', label: 'Check registration open' },
        { filter: 'registrationFinished', label: 'Check registration finished' },
        { filter: 'finished', label: 'Check finished tournaments' }
    ].filter((action) => action.filter !== listFilters.statusFilter && hasTournamentsForFilter(action.filter));

    const activeTournament =
        tournamentId && tournaments.length > 0
            ? tournaments.find((tournament) => tournament.id === tournamentId) || null
            : null;
    const isFullPageView = Boolean(activeTournament);
    const seasonFilter = searchParams.get('season') || '';
    const sortedTournaments = sortTournamentsForList(filteredTournaments, sortBy, matcherinoBountyByUrl);
    const seasonRows = buildSeasonRows(sortedTournaments, seasons, seasonFilter);
    const listedCupCount = seasonRows.filter((row) => row.kind === 'cup').length;
    const hasListedCups = listedCupCount > 0;
    const filtersActive = hasActiveTournamentListFilters(listFilters);
    const activeEmptyState = !hasListedCups
        ? filtersActive
            ? {
                  title: 'No tournaments match the selected filters.',
                  text: 'Try broadening your search or reset filters to see all cups.'
              }
            : seasonFilter
              ? {
                    title: 'No cups in this season for the current filter.',
                    text: 'Show all cups, or pick another status filter.'
                }
              : emptyStateCopy[listFilters.statusFilter]
        : null;
    const activeSeasonName = activeTournament?.seasonId
        ? seasons.find((season) => season.id === activeTournament.seasonId)?.name || ''
        : '';
    const tournamentList =
        tournaments.length > 0 ? (
            <ul className={classes.tournamentList}>
                {activeEmptyState && (
                    <li className={classes.noTournaments}>
                        <p className={classes.emptyStateTitle}>{activeEmptyState.title}</p>
                        <p className={classes.emptyStateText}>{activeEmptyState.text}</p>
                        {filtersActive ? (
                            <div className={classes.emptyStateActions}>
                                <button
                                    type="button"
                                    className={`${classes.btn} ${classes.btnPrimary}`}
                                    onClick={resetListFilters}
                                >
                                    Reset filters
                                </button>
                            </div>
                        ) : (
                            emptyStateActions.length > 0 && (
                                <div className={classes.emptyStateActions}>
                                    {emptyStateActions.map((action) => (
                                        <button
                                            key={action.filter}
                                            type="button"
                                            className={`${classes.btn} ${classes.btnPrimary}`}
                                            onClick={() =>
                                                updateListFilters({ ...listFilters, statusFilter: action.filter })
                                            }
                                        >
                                            {action.label}
                                        </button>
                                    ))}
                                </div>
                            )
                        )}
                    </li>
                )}
                {seasonRows.map((row) => {
                    if (row.kind === 'heading') {
                        return (
                            <li key={`season-${row.season.id}`} className={classes.seasonHeading}>
                                <h3>{row.season.name}</h3>
                                <span>
                                    {row.count} {row.count === 1 ? 'cup' : 'cups'}
                                </span>
                            </li>
                        );
                    }

                    const tournament = row.tournament;
                    maxTournamnetPlayers = tournament.maxPlayers;

                    const displayableWinners = getDisplayableWinnerEntries(tournament.winners);
                    const matcherinoCupUrl = getTournamentMatcherinoUrl(tournament);
                    const confirmedRosterCount = countConfirmedBracketParticipants(
                        getTournamentPlayersObject(tournament)
                    );
                    const pendingRosterCount = countPendingBracketParticipants(getTournamentPlayersObject(tournament));
                    const selfParticipantEntry = userNickName
                        ? findTournamentParticipantEntryByNickname(getTournamentPlayersObject(tournament), userNickName)
                        : null;
                    const selfIsPendingWaitlist =
                        selfParticipantEntry?.player &&
                        getEffectiveParticipantStatus(selfParticipantEntry.player) === PARTICIPANT_STATUS.PENDING;
                    const dateLabel = formatTournamentDateLabel(tournament.date);
                    const prizeMeta = getCompactPrizeMeta(tournament);
                    const prizeBadge = getTournamentListPrizeBadge(tournament, matcherinoBountyByUrl);
                    const effectiveStatus = getEffectiveTournamentStatus(tournament);
                    const firebaseUid = getFirebaseUid();
                    const commentatorRequest = getCommentatorRequestForUser(tournament, firebaseUid);
                    const approvedCommentator = getApprovedCommentator(tournament, firebaseUid);
                    const pendingCommentatorRequests = getPendingCommentatorRequests(tournament);
                    const approvedCommentators = getApprovedCommentators(tournament);
                    const canManageCommentators = canManageCommentatorRequests(tournament, {
                        isAdmin,
                        userNickName,
                        firebaseUid
                    });
                    const canRequestCommentator =
                        isLogged &&
                        canRequestTournamentCommentator(tournament) &&
                        !approvedCommentator &&
                        !commentatorRequest;
                    const canToggleCommentating = canToggleTournamentCommentating(tournament, firebaseUid);

                    return (
                        <li key={tournament.id} className={classes.bracket}>
                            <header className={classes.cardHeader}>
                                <div className={classes.cardHeaderMain}>
                                    <h3 className={classes.tournamentTitle}>
                                        <span className={classes.tournamentName}>{tournament.name}</span>
                                        {isAdmin && !isPublicTournament(tournament) ? (
                                            <span className={classes.privateTag}>Private</span>
                                        ) : null}
                                        {tournament.loserBracket ? (
                                            <span className={classes.formatTag}>Double elim</span>
                                        ) : null}
                                        {isChampionsLeagueType(tournament.type) ? (
                                            <span className={classes.formatTag}>
                                                {isChampionsLeagueTwoGroupType(tournament.type)
                                                    ? 'CL Two Groups'
                                                    : 'Champions League'}
                                            </span>
                                        ) : null}
                                        {tournament.type === 'cs-swiss' ? (
                                            <span className={classes.formatTag}>CS Swiss</span>
                                        ) : null}
                                        {isShowmatchTournament(tournament) ? (
                                            <span className={classes.formatTag}>Showmatch</span>
                                        ) : null}
                                        {getTournamentMinRating(tournament) ? (
                                            <span className={`${classes.formatTag} ${classes.minRatingTag}`}>
                                                {formatMinRatingBadgeLabel(getTournamentMinRating(tournament))}
                                            </span>
                                        ) : null}
                                        {seasons.find((season) => season.id === tournament.seasonId)?.name ? (
                                            <span className={classes.formatTag}>
                                                {seasons.find((season) => season.id === tournament.seasonId).name}
                                            </span>
                                        ) : null}
                                    </h3>
                                    {(isAdmin || (isTournamentCreator(tournament, userNickName) && canAssignSeasonOnCup)) &&
                                    seasons.length > 0 ? (
                                        <label className={classes.seasonAssign}>
                                            Season
                                            <select
                                                aria-label={`Season for ${tournament.name}`}
                                                value={tournament.seasonId || ''}
                                                disabled={seasonSavingId === tournament.id}
                                                onChange={(event) =>
                                                    handleAssignSeason(tournament.id, event.target.value)
                                                }
                                            >
                                                <option value="">No season</option>
                                                {seasons.map((season) => (
                                                    <option key={season.id} value={season.id}>
                                                        {season.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    ) : null}
                                    {canManageSeasonCupPoints &&
                                    (isAdmin || isTournamentCreator(tournament, userNickName)) &&
                                    tournament.seasonId ? (
                                        <div className={classes.seasonPointsRow}>
                                            <label className={classes.seasonAssign}>
                                                <input
                                                    type="checkbox"
                                                    checked={tournament.awardsSeasonPoints !== false}
                                                    onChange={async (event) => {
                                                        const awardsSeasonPoints = event.target.checked;
                                                        setSeasonSavingId(tournament.id);
                                                        try {
                                                            await authFetch(
                                                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournament.id}.json`,
                                                                {
                                                                    method: 'PATCH',
                                                                    headers: { 'Content-Type': 'application/json' },
                                                                    body: JSON.stringify({ awardsSeasonPoints })
                                                                }
                                                            );
                                                            setTournaments((prev) =>
                                                                prev.map((item) =>
                                                                    item.id === tournament.id
                                                                        ? { ...item, awardsSeasonPoints }
                                                                        : item
                                                                )
                                                            );
                                                            await refreshSeasonCupPointsAfterTournamentFinish(
                                                                tournament.id
                                                            );
                                                        } catch (error) {
                                                            authCtx.setNotificationShown(
                                                                true,
                                                                error.message ||
                                                                    'Could not save season points setting.',
                                                                'error',
                                                                6
                                                            );
                                                        } finally {
                                                            setSeasonSavingId(null);
                                                        }
                                                    }}
                                                />
                                                Awards season cup points
                                            </label>
                                            <label className={classes.seasonAssign}>
                                                Points preset
                                                <select
                                                    aria-label={`Season points preset for ${tournament.name}`}
                                                    value={
                                                        tournament.seasonPointsPreset ||
                                                        SEASON_POINTS_PRESETS.FAST_CUP_STANDARD
                                                    }
                                                    disabled={seasonSavingId === tournament.id}
                                                    onChange={async (event) => {
                                                        const seasonPointsPreset = event.target.value;
                                                        setSeasonSavingId(tournament.id);
                                                        try {
                                                            await authFetch(
                                                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournament.id}.json`,
                                                                {
                                                                    method: 'PATCH',
                                                                    headers: { 'Content-Type': 'application/json' },
                                                                    body: JSON.stringify({ seasonPointsPreset })
                                                                }
                                                            );
                                                            setTournaments((prev) =>
                                                                prev.map((item) =>
                                                                    item.id === tournament.id
                                                                        ? { ...item, seasonPointsPreset }
                                                                        : item
                                                                )
                                                            );
                                                            await refreshSeasonCupPointsAfterTournamentFinish(
                                                                tournament.id
                                                            );
                                                        } catch (error) {
                                                            authCtx.setNotificationShown(
                                                                true,
                                                                error.message || 'Could not save points preset.',
                                                                'error',
                                                                6
                                                            );
                                                        } finally {
                                                            setSeasonSavingId(null);
                                                        }
                                                    }}
                                                >
                                                    <option value={SEASON_POINTS_PRESETS.FAST_CUP_STANDARD}>
                                                        Fast Cup standard
                                                    </option>
                                                    <option value={SEASON_POINTS_PRESETS.MAJOR_CUP}>
                                                        Major cup (2×)
                                                    </option>
                                                </select>
                                            </label>
                                        </div>
                                    ) : null}
                                    <p className={classes.cardMetaRibbon}>
                                        {buildTournamentListMetaParts({
                                            statusLabel: getStatusDisplayLabel(effectiveStatus),
                                            tournament,
                                            confirmedCount: confirmedRosterCount,
                                            maxPlayers: maxTournamnetPlayers,
                                            prizeLabel:
                                                prizeMeta ||
                                                (prizeBadge.showBadge ? prizeBadge.amountLabel : null),
                                            t
                                        }).map((part, index, all) => (
                                            <span key={`${part}-${index}`} className={classes.cardMetaSegment}>
                                                {index > 0 ? (
                                                    <span className={classes.metaDot} aria-hidden="true">
                                                        ·
                                                    </span>
                                                ) : null}
                                                <span
                                                    className={
                                                        index === 0
                                                            ? `${classes.statusBadge} ${classes.metaStatusInline} ${classes[getTournamentStatusClass(effectiveStatus)]}`
                                                            : index === all.length - 1 && (prizeMeta || prizeBadge.showBadge)
                                                              ? classes.metaPrize
                                                              : undefined
                                                    }
                                                >
                                                    {part}
                                                </span>
                                            </span>
                                        ))}
                                        {pendingRosterCount > 0 ? (
                                            <span className={classes.cardMetaSegment}>
                                                <span className={classes.metaDot} aria-hidden="true">
                                                    ·
                                                </span>
                                                <span>{pendingRosterCount} waiting</span>
                                            </span>
                                        ) : null}
                                        {tournament.status === 'Registration finished!' ? (
                                            <span className={classes.cardMetaSegment}>
                                                <span className={classes.metaDot} aria-hidden="true">
                                                    ·
                                                </span>
                                                <span className={classes.fullLabel}>Seats full</span>
                                            </span>
                                        ) : null}
                                    </p>
                                    {dateLabel ? (
                                        <p className={classes.cardMetaDate}>
                                            <span className={classes.srOnly}>Start: </span>
                                            {dateLabel}
                                        </p>
                                    ) : null}
                                </div>
                                {renderTournamentComplexityAside(tournament)}
                            </header>
                            <div className={classes.cardBody}>
                                <div className={classes.cardMain}>
                                    <div className={classes.playersSection}>
                                        <div className={classes.playersHeader}>
                                            <button
                                                className={`${classes.btn} ${classes.btnToggle}`}
                                                onClick={() => toggleShowPlayers(tournament.id)}
                                            >
                                                {showPlayers[tournament.id] ? 'Hide players' : 'Show players'}
                                            </button>
                                        </div>
                                        {showPlayers[tournament.id] &&
                                            renderPlayerList(
                                                getTournamentPlayersObject(tournament),
                                                buildPlayerListOptions(tournament)
                                            )}
                                    </div>

                                    {(canRequestCommentator ||
                                        commentatorRequest ||
                                        approvedCommentator ||
                                        approvedCommentators.length > 0 ||
                                        (canManageCommentators && pendingCommentatorRequests.length > 0)) && (
                                        <div className={classes.commentatorSection}>
                                            <div className={classes.commentatorHeader}>
                                                <p className={classes.infoLabel}>Commentators</p>
                                                {approvedCommentators.some(
                                                    (commentator) => commentator.isCommentating
                                                ) ? (
                                                    <span className={classes.commentatorLiveBadge}>On air</span>
                                                ) : null}
                                            </div>

                                            {approvedCommentators.length > 0 ? (
                                                <ul className={classes.commentatorList}>
                                                    {approvedCommentators.map((commentator) => {
                                                        const watchUrl = getTwitchWatchUrl(commentator.twitchLogin);
                                                        return (
                                                            <li
                                                                key={commentator.commentatorUid}
                                                                className={classes.commentatorItem}
                                                            >
                                                                <span className={classes.commentatorName}>
                                                                    {commentator.name}
                                                                </span>
                                                                {commentator.isCommentating ? (
                                                                    <span className={classes.commentatorLiveBadge}>
                                                                        Commentating
                                                                    </span>
                                                                ) : null}
                                                                {watchUrl ? (
                                                                    <a
                                                                        href={watchUrl}
                                                                        target="_blank"
                                                                        rel="noreferrer"
                                                                        className={classes.commentatorWatchLink}
                                                                    >
                                                                        Twitch
                                                                    </a>
                                                                ) : null}
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            ) : (
                                                <p className={classes.commentatorHint}>
                                                    Streamers can apply to commentate this cup once approved by the
                                                    host.
                                                </p>
                                            )}

                                            {canRequestCommentator ? (
                                                <button
                                                    type="button"
                                                    className={classes.btn}
                                                    disabled={commentatorActionKey === `${tournament.id}:request`}
                                                    onClick={() => handleRequestCommentator(tournament)}
                                                >
                                                    {commentatorActionKey === `${tournament.id}:request`
                                                        ? 'Submitting…'
                                                        : 'Request to commentate'}
                                                </button>
                                            ) : null}

                                            {commentatorRequest ? (
                                                <div className={classes.registrationActions}>
                                                    <div className={classes.registeredBadge}>
                                                        Commentator request pending
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnDanger}`}
                                                        disabled={commentatorActionKey === `${tournament.id}:withdraw`}
                                                        onClick={() => handleWithdrawCommentatorRequest(tournament)}
                                                    >
                                                        {commentatorActionKey === `${tournament.id}:withdraw`
                                                            ? 'Withdrawing…'
                                                            : 'Withdraw request'}
                                                    </button>
                                                </div>
                                            ) : null}

                                            {approvedCommentator ? (
                                                <div className={classes.registrationActions}>
                                                    <div className={classes.registeredBadge}>Approved commentator</div>
                                                    {canToggleCommentating ? (
                                                        <button
                                                            type="button"
                                                            className={`${classes.btn} ${
                                                                approvedCommentator.isCommentating
                                                                    ? classes.btnDanger
                                                                    : classes.btnSuccess
                                                            }`}
                                                            disabled={
                                                                commentatorActionKey === `${tournament.id}:commentating`
                                                            }
                                                            onClick={() =>
                                                                handleToggleCommentating(
                                                                    tournament,
                                                                    !approvedCommentator.isCommentating
                                                                )
                                                            }
                                                        >
                                                            {commentatorActionKey === `${tournament.id}:commentating`
                                                                ? 'Saving…'
                                                                : approvedCommentator.isCommentating
                                                                  ? 'Stop commentating'
                                                                  : 'Start commentating'}
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : null}

                                            {canManageCommentators && pendingCommentatorRequests.length > 0 ? (
                                                <div className={classes.commentatorRequestsPanel}>
                                                    <p className={classes.commentatorRequestsTitle}>Pending requests</p>
                                                    <ul className={classes.commentatorRequestsList}>
                                                        {pendingCommentatorRequests.map((request) => (
                                                            <li
                                                                key={request.requestId}
                                                                className={classes.commentatorRequestItem}
                                                            >
                                                                <div className={classes.commentatorRequestMeta}>
                                                                    <span>{request.name}</span>
                                                                    {request.twitchLogin ? (
                                                                        <a
                                                                            href={getTwitchWatchUrl(
                                                                                request.twitchLogin
                                                                            )}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className={classes.commentatorWatchLink}
                                                                        >
                                                                            @{request.twitchLogin}
                                                                        </a>
                                                                    ) : null}
                                                                </div>
                                                                <div className={classes.commentatorRequestActions}>
                                                                    <button
                                                                        type="button"
                                                                        className={`${classes.btn} ${classes.btnSuccess}`}
                                                                        disabled={
                                                                            commentatorActionKey ===
                                                                            `${tournament.id}:approve:${request.requestId}`
                                                                        }
                                                                        onClick={() =>
                                                                            handleApproveCommentator(
                                                                                tournament,
                                                                                request.requestId,
                                                                                request
                                                                            )
                                                                        }
                                                                    >
                                                                        Approve
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className={`${classes.btn} ${classes.btnDanger}`}
                                                                        disabled={
                                                                            commentatorActionKey ===
                                                                            `${tournament.id}:reject:${request.requestId}`
                                                                        }
                                                                        onClick={() =>
                                                                            handleRejectCommentator(
                                                                                tournament,
                                                                                request.requestId,
                                                                                request.name
                                                                            )
                                                                        }
                                                                    >
                                                                        Reject
                                                                    </button>
                                                                </div>
                                                            </li>
                                                        ))}
                                                    </ul>
                                                </div>
                                            ) : null}
                                        </div>
                                    )}

                                    <div className={classes.actionButtons}>
                                        <button
                                            className={`${classes.btn} ${classes.btnPrimary}`}
                                            onClick={() =>
                                                showDetailsHandler(
                                                    tournament.status,
                                                    tournament.winners,
                                                    tournament.id,
                                                    tournament
                                                )
                                            }
                                        >
                                            {getTournamentViewLabel(tournament.type)}
                                        </button>

                                        {canDeleteTournament(tournament, { isAdmin, userNickName }) && (
                                            <button
                                                type="button"
                                                className={`${classes.btn} ${classes.btnDangerQuiet}`}
                                                disabled={
                                                    deletingTournamentId === tournament.id ||
                                                    isTournamentDeleteBlocked(tournament)
                                                }
                                                title={
                                                    isTournamentDeleteBlocked(tournament)
                                                        ? 'Cannot delete after the tournament has started'
                                                        : undefined
                                                }
                                                onClick={() => handleDeleteTournament(tournament)}
                                            >
                                                {deletingTournamentId === tournament.id ? 'Deleting…' : 'Delete'}
                                            </button>
                                        )}

                                        {checkRegisterUser(userNickName, getTournamentPlayersObject(tournament)) ? (
                                            <div className={classes.registrationActions}>
                                                <div className={classes.registeredBadge}>
                                                    {selfIsPendingWaitlist
                                                        ? 'Waitlist (pending confirmation)'
                                                        : 'You are registered'}
                                                </div>
                                                {selfIsPendingWaitlist ? (
                                                    <p className={classes.waitlistNotice}>{WAITLIST_PLAYER_NOTICE}</p>
                                                ) : null}
                                                {matcherinoCupUrl && selfIsPendingWaitlist ? (
                                                    <MatcherinoEventDetailsCard
                                                        matcherinoUrl={matcherinoCupUrl}
                                                        tournament={tournament}
                                                        compact
                                                        defaultOpen={false}
                                                    />
                                                ) : null}
                                                {canLeaveTournament(tournament) && (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnDanger}`}
                                                        disabled={leavingTournamentId === tournament.id}
                                                        onClick={() => handleLeaveTournament(tournament)}
                                                    >
                                                        {leavingTournamentId === tournament.id
                                                            ? 'Leaving…'
                                                            : 'Leave tournament'}
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            countRegisteredPlayers(tournament) < tournament.maxPlayers &&
                                            canShowSelfRegister(tournament) && (
                                                <button
                                                    className={classes.btn}
                                                    onClick={() => requestSelfRegister(tournament)}
                                                >
                                                    Register
                                                </button>
                                            )
                                        )}
                                    </div>

                                    {showDetails &&
                                        clickedId === tournament.id &&
                                        !isFullPageView &&
                                        renderPlayerList(
                                            getTournamentPlayersObject(tournament),
                                            buildPlayerListOptions(tournament)
                                        )}
                                    {canInviteTournamentPlayers(tournament, {
                                        isAdmin,
                                        userNickName,
                                        registeredCount: confirmedRosterCount,
                                        maxPlayers: tournament.maxPlayers
                                    }) && (
                                        <div className={classes.inputGroup}>
                                            <label htmlFor={`nickname-${tournament.id}`}>
                                                {isTournamentCreator(tournament, userNickName) && !isAdmin
                                                    ? 'Invite player by nickname'
                                                    : "Player's Nickname"}
                                            </label>
                                            {!isAdmin && isTournamentCreator(tournament, userNickName) && (
                                                <p className={classes.hostInviteHint}>
                                                    Invited players join for free. Remaining seats can self-register on
                                                    KonoPlay at no charge.
                                                </p>
                                            )}
                                            <input
                                                type="text"
                                                id={`nickname-${tournament.id}`}
                                                ref={nicknameRef}
                                                value={nicknameQuery}
                                                onChange={(e) => {
                                                    const value = e.target.value;
                                                    setNicknameQuery(value);
                                                    updateNicknameSuggestions(
                                                        value,
                                                        getTournamentPlayersObject(tournament)
                                                    );
                                                }}
                                                onFocus={() =>
                                                    updateNicknameSuggestions(
                                                        nicknameQuery,
                                                        getTournamentPlayersObject(tournament)
                                                    )
                                                }
                                                onKeyDown={(e) => handleNicknameKeyDown(e, tournament)}
                                                onBlur={() => {
                                                    setTimeout(() => {
                                                        setNicknameSuggestions([]);
                                                        setActiveSuggestionIndex(-1);
                                                    }, 120);
                                                }}
                                                autoComplete="off"
                                                required
                                            />
                                            {nicknameSuggestions.length > 0 && (
                                                <div className={classes.suggestionsList}>
                                                    {nicknameSuggestions.map((nickname, index) => (
                                                        <button
                                                            key={nickname}
                                                            type="button"
                                                            className={
                                                                index === activeSuggestionIndex
                                                                    ? `${classes.suggestionItem} ${classes.suggestionItemActive}`
                                                                    : classes.suggestionItem
                                                            }
                                                            onMouseDown={(e) => {
                                                                e.preventDefault();
                                                                setNicknameQuery(nickname);
                                                                setNicknameSuggestions([]);
                                                                setActiveSuggestionIndex(-1);
                                                            }}
                                                            onMouseEnter={() => setActiveSuggestionIndex(index)}
                                                        >
                                                            {nickname}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                            <div className={classes.adminActions}>
                                                <button
                                                    className={classes.btn}
                                                    disabled={addingPlayerTournamentId === tournament.id}
                                                    onClick={() => {
                                                        const selectedNickname =
                                                            activeSuggestionIndex >= 0
                                                                ? nicknameSuggestions[activeSuggestionIndex]
                                                                : nicknameQuery.trim();
                                                        if (!selectedNickname) {
                                                            return;
                                                        }
                                                        addUserTournament(
                                                            tournament.id,
                                                            selectedNickname,
                                                            getTournamentPlayersObject(tournament),
                                                            tournament.maxPlayers,
                                                            { isAdminManagedAdd: true }
                                                        );
                                                    }}
                                                >
                                                    {addingPlayerTournamentId === tournament.id ? (
                                                        <span className={classes.loadingInline}>
                                                            <span className={classes.spinner}></span>
                                                            Adding...
                                                        </span>
                                                    ) : isTournamentCreator(tournament, userNickName) && !isAdmin ? (
                                                        'Invite player'
                                                    ) : (
                                                        'Add player'
                                                    )}
                                                </button>
                                                {isAdmin && (
                                                    <button
                                                        className={`${classes.btn} ${classes.btnDanger}`}
                                                        onClick={() =>
                                                            fillTournamentWithRandomPlayers(
                                                                tournament.id,
                                                                getTournamentPlayersObject(tournament),
                                                                tournament.maxPlayers
                                                            )
                                                        }
                                                    >
                                                        Fill with random players
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {(authCtx.isAdmin || isTournamentCreator(tournament, userNickName)) &&
                                        tournament.status === 'Registration finished!' && (
                                            <div className={classes.startCta}>
                                                {tournament.type === 'league' ? (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnStart}`}
                                                        onClick={() => handleStartLeague(tournament.id)}
                                                    >
                                                        Start league
                                                    </button>
                                                ) : null}
                                                {tournament.type === 'swiss' ? (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnStart}`}
                                                        onClick={() => handleStartSwiss(tournament.id)}
                                                    >
                                                        Start Swiss
                                                    </button>
                                                ) : null}
                                                {tournament.type === 'cs-swiss' ? (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnStart}`}
                                                        onClick={() => handleStartSwiss(tournament.id)}
                                                    >
                                                        Start CS Swiss
                                                    </button>
                                                ) : null}
                                                {isChampionsLeagueType(tournament.type) ? (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnStart}`}
                                                        onClick={() => {
                                                            setClickedId(tournament.id);
                                                            setTournamentPlayers(
                                                                getConfirmedBracketParticipantsObject(
                                                                    tournament.players || {}
                                                                )
                                                            );
                                                            if (tournament.randomBracket) {
                                                                setSpinningWheelMode('champions-league');
                                                                setShowLiveDraw(true);
                                                                return;
                                                            }
                                                            handleStartChampionsLeague(tournament.id);
                                                        }}
                                                    >
                                                        {tournament.randomBracket
                                                            ? 'Draw groups (wheel)'
                                                            : isChampionsLeagueTwoGroupType(tournament.type)
                                                              ? 'Start first group stage'
                                                              : 'Start group stage'}
                                                    </button>
                                                ) : null}
                                                {!isScheduleTournamentType(tournament.type) ? (
                                                    <button
                                                        type="button"
                                                        className={`${classes.btn} ${classes.btnStart}`}
                                                        onClick={() =>
                                                            showDetailsHandler(
                                                                tournament.status,
                                                                tournament.winners,
                                                                tournament.id,
                                                                tournament
                                                            )
                                                        }
                                                    >
                                                        Start tournament
                                                    </button>
                                                ) : null}
                                            </div>
                                        )}
                                </div>

                                <aside className={classes.cardAside}>
                                    {!tournament.status.includes('Finished') && matcherinoCupUrl ? (
                                        <div className={classes.prizePool}>
                                            <MatcherinoEventDetailsCard
                                                matcherinoUrl={matcherinoCupUrl}
                                                tournament={tournament}
                                            />
                                        </div>
                                    ) : displayableWinners.length > 0 ? (
                                        <div className={classes.winnersSection}>
                                            <h4>Winners</h4>
                                            {displayableWinners.map(([place, winner]) => (
                                                <div key={place} className={classes.winnerItem}>
                                                    <span className={classes.placeOrdinal}>
                                                        <SwosPodiumCupForPlace place={place} size={20} />
                                                    </span>
                                                    <span className={classes.winnerNameLarge}>{winner}</span>
                                                    <span className={classes.winnerStars}>
                                                        <StarsComponent
                                                            stars={roundToHalfStar(getWinnerStars(tournament, winner))}
                                                        />
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    ) : null}
                                </aside>
                            </div>
                        </li>
                    );
                })}
            </ul>
        ) : (
            <div className={classes.noTournaments}>No current tournaments available</div>
        );

    if (isFullPageView) {
        return (
            <>
                <div className={classes.tournamentFullPage}>
                    <div className={classes.tournamentFullPageBar}>
                        <div className={classes.tournamentBannerActions}>
                            <button type="button" className={classes.tournamentBackBtn} onClick={closeTournamentView}>
                                {t('tournaments.page.back')}
                            </button>
                            <CopyShareLinkButton appPath={`/tournaments/homm3/${tournamentId || clickedId}`} />
                        </div>
                        {hasHotaMatchRegulations(activeTournament) ? (
                            <PilotBugReportButton tournament={activeTournament} tournamentId={clickedId} />
                        ) : null}
                        <div className={classes.tournamentBanner}>
                            <h2 className={classes.tournamentFullPageTitle}>
                                {activeTournament.name}
                                {activeSeasonName ? (
                                    <span className={classes.formatTag}>{activeSeasonName}</span>
                                ) : null}
                                {getTournamentMinRating(activeTournament) ? (
                                    <span className={`${classes.formatTag} ${classes.minRatingTag}`}>
                                        {formatMinRatingBadgeLabel(getTournamentMinRating(activeTournament))}
                                    </span>
                                ) : null}
                            </h2>
                            <span
                                className={`${classes.statusBadge} ${classes.tournamentBannerStatus} ${classes[getTournamentStatusClass(getEffectiveTournamentStatus(activeTournament))] || ''}`}
                            >
                                {getStatusDisplayLabel(getEffectiveTournamentStatus(activeTournament))}
                            </span>
                            {activeTournament.createdBy ? (
                                <p className={classes.tournamentOrganizer}>
                                    {t('tournaments.page.organizer')} {activeTournament.createdBy}
                                    <HostOrganizerBadge
                                        hostPlanTier={activeTournament.hostPlanTier}
                                        isTournamentOrganizer
                                    />
                                </p>
                            ) : null}
                        </div>
                    </div>
                    <div className={classes.tournamentFullPageBody}>
                        <TournamentHub
                            tournament={activeTournament}
                            activeTab={hubTab}
                            onTabChange={handleHubTabChange}
                        >
                            {showLiveDraw && activeTournament ? (
                                <LiveDrawCeremony
                                    tournamentId={clickedId}
                                    tournament={activeTournament}
                                    players={tournamentPlayers}
                                    onStartTournament={handleStartTournament}
                                    presentationMode={spinningWheelMode}
                                />
                            ) : (
                                <TournamentBracket
                                    key={clickedId}
                                    fullScreen
                                    maxPlayers={activeTournament.maxPlayers}
                                    tournamentId={clickedId}
                                    tournamentStatus={tournamentStatus}
                                    tournamentWinners={tournamentWinnersObject}
                                    strictCastlePick={isStrictCastlePickEnabled(activeTournament)}
                                    createdBy={activeTournament.createdBy || null}
                                    createdByUid={activeTournament.createdByUid || null}
                                    matchRegulationsTournament={activeTournament}
                                />
                            )}
                        </TournamentHub>
                    </div>
                    {hasHotaMatchRegulations(activeTournament) ? (
                        <div className={classes.tournamentPilotBugFooter}>
                            <PilotBugReportButton tournament={activeTournament} tournamentId={clickedId} />
                        </div>
                    ) : null}
                </div>
                {registrationModalNode}
            </>
        );
    }

    return (
        <>
            <div className={`${classes.tournamentContainer} data-page`}>
                <div className={classes.pageHeader}>
                    <div className={classes.pageTitleBlock}>
                        <h2 className={classes.tournamentHeader}>{t('tournaments.page.title')}</h2>
                        <p className={classes.pageSubtitle}>{t('tournaments.page.subtitle')}</p>
                    </div>
                    <div className={classes.headerActions}>
                        {isLogged && (
                            <button
                                type="button"
                                className={`${classes.addTournamentBtn} ${isAddTournamentDisabled ? classes.addTournamentBtnMuted : ''}`}
                                onClick={openAddTournament}
                                title={addTournamentHint}
                            >
                                {t('tournaments.page.add')}
                            </button>
                        )}
                        <select
                            className={classes.statusFilter}
                            value={sortBy}
                            onChange={(e) => handleSortChange(e.target.value)}
                            aria-label="Sort tournaments"
                        >
                            <option value="date">{t('tournaments.sort.date')}</option>
                            <option value="stars">{t('tournaments.sort.stars')}</option>
                            <option value="prizePool">{t('tournaments.sort.prizePool')}</option>
                        </select>
                    </div>
                </div>
                <TournamentListScopeTabs
                    scope={listFilters.listScope}
                    archiveYear={listFilters.archiveYear}
                    archiveYears={archiveYears}
                    onScopeChange={handleListScopeChange}
                    onArchiveYearChange={handleArchiveYearChange}
                />
                <TournamentListFilterBar
                    filters={listFilters}
                    onChange={updateListFilters}
                    onReset={resetListFilters}
                    resultCount={listedCupCount}
                    isAdmin={isAdmin}
                />
                <SeasonBar
                    seasons={seasons}
                    tournaments={filteredTournaments}
                    selectedId={seasonFilter}
                    onSelect={selectSeason}
                    loadError={isLogged ? seasonsError : ''}
                />
                {tournamentList}
            </div>
            {registrationModalNode}
        </>
    );
};

export default TournamentList;

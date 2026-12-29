import { useEffect, useState, useContext, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { stripUiFields, moveProgressFieldsToNested } from './progress/gameProgressApi';
import { updateGameStatusForPartialProgress } from './progress/gameStatusUtils';
import {
    addScoreToUser,
    getNewRating,
    getPlayerPrizeTotal,
    loadUserById,
    lookForTournamentName,
    lookForUserId,
    lookForUserPrevScore,
    pullTournamentPrizes,
    fetchCastlesList,
    snapshotLeaderboardRanks,
    getPairProgress,
    savePairProgress,
    updatePairProgressStage,
    updatePairProgressCastle
} from '../../../api/api';
import { refreshSeasonCupPointsAfterTournamentFinish } from '../../../api/seasonCupPoints';
import { buildManualKickoffBracket, tournamentUsesManualBracketSeed } from '../../../utils/manualKickoffBracket';
import { PlayerBracket } from './PlayerBracket/PlayerBracket';
import StatsPopup from '../../StatsPopup/StatsPopup';
import LiveDrawCeremony from '../../LiveDraw/LiveDrawCeremony';
import { usesLiveDraw } from '../../../utils/liveDraw';
import Modal from '../../Modal/Modal.js';
import ReportGameModal from './ReportGameModal';
import { getReportModalAnchorGameIndex } from './reportGameModalUtils';
import { applyBountyClaimOnMatchFinish } from '../../../utils/tournamentBounty';
import { isDoublesTournament } from '../../../utils/tournamentDoubles';
import LeagueBracket from './LeagueBracket';
import CsSwissRulesBlock from './CsSwissRulesBlock';
import HotaMatchRegulations from './HotaMatchRegulations';
import {
    CS_SWISS_LOSS_LIMIT,
    CS_SWISS_WIN_TARGET,
    createSwissRoundDeadline,
    generateCsSwissPlayoffStages,
    generateNextCsSwissRoundPairings,
    generateNextSwissRoundPairings,
    getGamesPerMatch,
    isCsSwissComplete,
    isSwissRoundComplete,
    normalizeGameType,
    repairSwissByePairs
} from './swissUtils';
import {
    dropLoserToBracket,
    isPlaceholderWinnerName,
    promoteLoserBracketWinner,
    resolveThirdPlaceFinisher,
    resolveThirdPlaceFromPlayoffPairs,
    shouldAwardThirdPlaceForStage
} from './loserBracketUtils';
import {
    getTournamentEntryStars,
    recalculateSitePlayerStars,
    refreshAndFreezeTournamentStars
} from '../../../utils/playerStars';
import { getConfirmedBracketParticipantsObject } from '../../../utils/tournamentParticipantStatus';
import { getBracketGenerationPlayerList, validateBracketStartRoster } from '../../../utils/tournamentBracketRoster';
import { formatStageLabelForDisplay } from '../../../utils/matchFixtureLabels';
import { canManageTournamentSwiss } from '../../../utils/tournamentVisibility';
import {
    generateKnockoutBracketStages,
    getChampionsLeagueScheduleStageIndex,
    getGroupLabels,
    getKnockoutPlayerCountForType,
    getQualifiedPlayers,
    isChampionsLeagueGroupStageComplete,
    isChampionsLeagueTwoGroupType,
    isChampionsLeagueType,
    isGroupDrawGridComplete,
    normalizeChampionsLeaguePhase,
    prepareChampionsLeagueFromDrawGrid,
    prepareChampionsLeagueGroupStage,
    prepareChampionsLeagueSecondGroupStage,
    compareStandingsWithHeadToHead,
    normalizeChampionsLeagueKnockoutGameType
} from './championsLeagueUtils';
import { setStageLabels as computeStageLabels } from '../../tournaments/tournament_api';
import MatchScheduleControl from './MatchScheduleControl';
import AuthContext from '../../../store/auth-context';
import { FIREBASE_DATABASE_URL } from '../../../config/firebase';
import {
    calculateAvailableCastlesFromBracket,
    inferScheduleView,
    normalizePlayoffPairs
} from '../../../utils/tournamentBracketNavigation';
import { fetchHeadToHeadStats } from '../../../utils/headToHeadStats';
import { authFetch } from '../../../api/authFetch';
import SwosPodiumCup from '../../SwosPodiumCup/SwosPodiumCup';
import cupClasses from '../../SwosPodiumCup/SwosPodiumCup.module.css';
import classes from './tournamentsBracket.module.css';
import { getCastleImage } from '../../../utils/castleImages';
import TournamentRosterList from './TournamentRosterList';

const uniquePlayerNames = [];
let isManualScore = false;
let clickedRadioButton;
let playersObj = {};
let tournamentName = null;

const getMatchFormatLabel = (type) => {
    const normalized = normalizeGameType(type);
    if (normalized === 'bo-5') {
        return 'BO5';
    }
    if (normalized === 'bo-3') {
        return 'BO3';
    }
    if (normalized === 'bo-2') {
        return 'BO2';
    }
    return 'BO1';
};

const repairChampionsLeagueKnockoutPair = (pair) => {
    if (!pair || pair.group || pair.type !== 'bo-2') {
        return { pair, repaired: false };
    }

    const repairedPair = {
        ...pair,
        type: 'bo-1',
        games: Array.isArray(pair.games)
            ? pair.games.slice(0, 1).map((game) => ({
                  ...game,
                  gameWinner: '',
                  castleWinner: ''
              }))
            : pair.games
    };

    if (pair.winner === 'draw') {
        repairedPair.winner = null;
        repairedPair.score1 = 0;
        repairedPair.score2 = 0;
        repairedPair.gameStatus = 'Not Started';
    }

    return { pair: repairedPair, repaired: true };
};

const MOBILE_KNOCKOUT_MQ = '(max-width: 768px)';

const isDoubleElimLabelSet = (labels = []) =>
    labels.includes('Grand Final') || labels.some((label) => String(label).startsWith('LB'));

/**
 * Desktop knockout pages as { left, right } pairs.
 * Single-elim keeps consecutive stages (… → Final).
 * Double-elim keeps WB and LB on separate tracks and closes with WB Final → Grand Final,
 * so WB Final is never shown beside LB R1 (they don't feed each other).
 */
const getKnockoutBracketPages = (labels, isMobileView) => {
    const allDisplayStages = labels.filter((stage) => stage !== 'Third Place');
    if (allDisplayStages.length === 0) {
        return [];
    }

    if (isMobileView) {
        return allDisplayStages.map((left) => ({ left, right: null }));
    }

    if (!isDoubleElimLabelSet(allDisplayStages)) {
        if (allDisplayStages.length === 1) {
            return [{ left: allDisplayStages[0], right: null }];
        }
        const pages = [];
        for (let index = 0; index < allDisplayStages.length - 1; index++) {
            pages.push({ left: allDisplayStages[index], right: allDisplayStages[index + 1] });
        }
        return pages;
    }

    const winnerStages = allDisplayStages.filter((label) => !String(label).startsWith('LB') && label !== 'Grand Final');
    const loserStages = allDisplayStages.filter((label) => String(label).startsWith('LB'));
    const pages = [];

    for (let index = 0; index < winnerStages.length - 1; index++) {
        pages.push({ left: winnerStages[index], right: winnerStages[index + 1] });
    }
    for (let index = 0; index < loserStages.length - 1; index++) {
        pages.push({ left: loserStages[index], right: loserStages[index + 1] });
    }

    if (allDisplayStages.includes('Grand Final') && winnerStages.includes('WB Final')) {
        pages.push({ left: 'WB Final', right: 'Grand Final' });
    } else if (allDisplayStages.includes('Grand Final') && loserStages.includes('LB Final')) {
        pages.push({ left: 'LB Final', right: 'Grand Final' });
    }

    if (pages.length === 0) {
        return allDisplayStages.map((left) => ({ left, right: null }));
    }

    return pages;
};

const useMobileKnockoutView = () => {
    const [isMobile, setIsMobile] = useState(
        () => typeof window !== 'undefined' && window.matchMedia(MOBILE_KNOCKOUT_MQ).matches
    );

    useEffect(() => {
        const mq = window.matchMedia(MOBILE_KNOCKOUT_MQ);
        const onChange = (event) => setIsMobile(event.matches);
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, []);

    return isMobile;
};

// Chains ELO across every played game in a series and returns the final ratings.
// Each game's result updates both running ratings before the next game is evaluated.
// Falls back to a single series-level calculation when no individual game data is available.
const calcSeriesRatings = (startRating1, startRating2, team1Name, team2Name, games, didWin1Fallback) => {
    const playedGames = Array.isArray(games) ? games.filter((g) => g.gameWinner && g.gameWinner !== '') : [];

    if (playedGames.length === 0) {
        return {
            r1: getNewRating(startRating1, startRating2, didWin1Fallback),
            r2: getNewRating(startRating2, startRating1, !didWin1Fallback)
        };
    }

    let r1 = startRating1;
    let r2 = startRating2;
    for (const game of playedGames) {
        const next1 = getNewRating(r1, r2, game.gameWinner === team1Name);
        const next2 = getNewRating(r2, r1, game.gameWinner === team2Name);
        r1 = next1;
        r2 = next2;
    }
    return { r1, r2 };
};

const buildMatchKey = (gameData, tournamentId) => {
    const normalize = (value) =>
        String(value ?? '')
            .trim()
            .toLowerCase();

    const gamesDigest = Array.isArray(gameData.games)
        ? gameData.games
              .map(
                  (g) =>
                      `${g.gameId ?? ''}:${normalize(g.gameWinner)}:${normalize(g.castle1)}:${normalize(g.castle2)}:${g.gold1 ?? 0}:${g.gold2 ?? 0}`
              )
              .join(';')
        : '';

    const rawKey = [
        normalize(tournamentId),
        normalize(gameData.tournamentName),
        normalize(gameData.gameType),
        normalize(gameData.opponent1),
        normalize(gameData.opponent2),
        normalize(gameData.score),
        normalize(gameData.winner),
        gamesDigest
    ].join('|');

    return encodeURIComponent(rawKey);
};

export const TournamentBracket = ({
    maxPlayers,
    tournamentId,
    tournamentStatus,
    tournamentWinners,
    fullScreen = false,
    strictCastlePick = false,
    createdBy = null,
    createdByUid = null,
    matchRegulationsTournament = null
}) => {
    const setDetailedProgressStage = (stage, extra = {}) => {
        setPlayoffPairs((prevPairs) => {
            const updatedPairs = [...prevPairs];
            const pair = updatedPairs[selectedStageIndex]?.[selectedPairIndex];
            if (pair) {
                pair.detailedStage = stage;
                Object.assign(pair, extra);
            }
            return updatedPairs;
        });
    };
    const authCtx = useContext(AuthContext);
    const syncSeasonCupPointsQuietly = async () => {
        try {
            await refreshSeasonCupPointsAfterTournamentFinish(tournamentId);
        } catch (error) {
            console.warn('Season cup points sync failed:', error);
        }
    };
    const canManageSwiss = canManageTournamentSwiss(
        { createdBy, createdByUid },
        { isAdmin: authCtx.isAdmin, userNickName: authCtx.userNickName }
    );
    const [stageLabels, setStageLabels] = useState([]);
    const [playoffPairs, setPlayoffPairs] = useState([]);
    const [startTournament, setStartTournament] = useState(false);
    const [isManualBracketSeed, setIsManualBracketSeed] = useState(false);
    const [manualSeedPreviewPairs, setManualSeedPreviewPairs] = useState(null);
    const [isSeedingManualBracket, setIsSeedingManualBracket] = useState(false);
    const [isCommittingManualBracket, setIsCommittingManualBracket] = useState(false);
    const reportDismissedRef = useRef(false);
    const [showCastlesModal, setShowCastlesModal] = useState(false);
    const [availableCastles, setAvailableCastles] = useState([]);
    const [showStats, setShowStats] = useState(false);
    const [stats, setStats] = useState(null);
    const [statsLoading, setStatsLoading] = useState(false);
    const [isLiveDrawOpen, setIsLiveDrawOpen] = useState(false);
    const [spinningWheelMode, setSpinningWheelMode] = useState('kickoff');
    const [isLeague, setIsLeague] = useState(false);
    const [isSwiss, setIsSwiss] = useState(false);
    const [isCsSwiss, setIsCsSwiss] = useState(false);
    const [isTournamentMetaLoading, setIsTournamentMetaLoading] = useState(true);
    const [hasLoserBracket, setHasLoserBracket] = useState(false);
    const [isChampionsLeague, setIsChampionsLeague] = useState(false);
    const [isChampionsLeagueTwoGroup, setIsChampionsLeagueTwoGroup] = useState(false);
    const [championsLeaguePhase, setChampionsLeaguePhase] = useState('group');
    const [scheduleScoringMode, setScheduleScoringMode] = useState('restart');
    const [championsGroups, setChampionsGroups] = useState({});
    const [championsGroupLabels, setChampionsGroupLabels] = useState([]);
    const [championsGroups2, setChampionsGroups2] = useState({});
    const [championsGroup2Labels, setChampionsGroup2Labels] = useState([]);
    const [swissCurrentRound, setSwissCurrentRound] = useState(1);
    const [swissTotalRounds, setSwissTotalRounds] = useState(0);
    const [swissPhase, setSwissPhase] = useState('swiss');
    const [swissWinTarget, setSwissWinTarget] = useState(CS_SWISS_WIN_TARGET);
    const [swissLossLimit, setSwissLossLimit] = useState(CS_SWISS_LOSS_LIMIT);
    const [swissRoundDeadlines, setSwissRoundDeadlines] = useState({});
    const [usesScheduleView, setUsesScheduleView] = useState(false);
    const [registeredPlayerNames, setRegisteredPlayerNames] = useState([]);
    const [isFinishingTournament, setIsFinishingTournament] = useState(false);
    const [showReportGameModal, setShowReportGameModal] = useState(false);
    const [selectedStageIndex, setSelectedStageIndex] = useState(null);
    const [selectedPairIndex, setSelectedPairIndex] = useState(null);
    const [selectedPairId, setSelectedPairId] = useState(null);
    const [selectedInitialGameId, setSelectedInitialGameId] = useState(null);
    const [activeBracketStage, setActiveBracketStage] = useState(0);
    const isMobileKnockoutView = useMobileKnockoutView();
    const [, setDisplayName] = useState('');
    const [urlHighlightPair, setUrlHighlightPair] = useState(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const highlightedPairRef = useRef(null);
    const lastTournamentIdRef = useRef(null);

    useEffect(() => {
        if (lastTournamentIdRef.current !== tournamentId) {
            reportDismissedRef.current = false;
            lastTournamentIdRef.current = tournamentId;
        }
        setShowReportGameModal(false);
        setSelectedStageIndex(null);
        setSelectedPairIndex(null);
        setSelectedPairId(null);
        setSelectedInitialGameId(null);
        setUrlHighlightPair(null);
        setIsLeague(false);
        setIsSwiss(false);
        setIsCsSwiss(false);
        setIsTournamentMetaLoading(true);
        setIsChampionsLeague(false);
        setIsChampionsLeagueTwoGroup(false);
        setChampionsLeaguePhase('group');
        setChampionsGroups({});
        setChampionsGroupLabels([]);
        setChampionsGroups2({});
        setChampionsGroup2Labels([]);
        setScheduleScoringMode('restart');
        setSwissPhase('swiss');
        setSwissWinTarget(CS_SWISS_WIN_TARGET);
        setSwissLossLimit(CS_SWISS_LOSS_LIMIT);
        setSwissRoundDeadlines({});
        setUsesScheduleView(false);
        setPlayoffPairs([]);
        setStageLabels([]);
        setManualSeedPreviewPairs(null);
        setIsManualBracketSeed(false);
        setActiveBracketStage(0);
        setIsFinishingTournament(false);
    }, [tournamentId]);

    const getScheduleStageOffset = (pairs = playoffPairs) => {
        if (isChampionsLeagueTwoGroup && championsLeaguePhase === 'knockout') {
            return 2;
        }

        if ((isChampionsLeague && championsLeaguePhase === 'knockout') || (isCsSwiss && swissPhase === 'playoffs')) {
            return Array.isArray(pairs?.[0]) ? 1 : 0;
        }

        return 0;
    };

    const championsScheduleStageIndex = isChampionsLeagueTwoGroup
        ? getChampionsLeagueScheduleStageIndex(championsLeaguePhase, true)
        : 0;
    const activeChampionsSchedulePairs = playoffPairs[championsScheduleStageIndex] || [];
    const activeChampionsGroupLabels =
        isChampionsLeagueTwoGroup && championsLeaguePhase === 'group2' ? championsGroup2Labels : championsGroupLabels;

    const getStageLabelForStorageIndex = (storageIndex, pairs = playoffPairs) => {
        const offset = getScheduleStageOffset(pairs);
        return stageLabels[storageIndex - offset] || stageLabels[storageIndex] || null;
    };

    const getStorageIndexForStageLabel = (stageLabel, pairs = playoffPairs) => {
        const labelIndex = stageLabels.indexOf(stageLabel);
        return labelIndex === -1 ? -1 : labelIndex + getScheduleStageOffset(pairs);
    };

    const resolveKnockoutDisplayStage = (storageStageIdx, labels, isMobileView = false) => {
        const pages = getKnockoutBracketPages(labels, isMobileView);
        if (pages.length === 0) {
            return 0;
        }

        const label = labels[storageStageIdx];
        if (!label) {
            return Math.min(storageStageIdx, pages.length - 1);
        }

        if (label === 'Third Place') {
            const finalPage = pages.findIndex((page) => page.left === 'Final' || page.right === 'Final');
            return finalPage !== -1 ? finalPage : pages.length - 1;
        }

        // Prefer the page where this stage is the left column; otherwise the right column.
        const leftPage = pages.findIndex((page) => page.left === label);
        if (leftPage !== -1) {
            return leftPage;
        }
        const rightPage = pages.findIndex((page) => page.right === label);
        if (rightPage !== -1) {
            return rightPage;
        }

        return Math.min(storageStageIdx, pages.length - 1);
    };

    // Auto-navigate to the stage+pair indicated by URL params (from Match Center / Live Arena)
    /* eslint-disable react-hooks/exhaustive-deps -- canReportGameForPair/getScheduleStageOffset are declared below */
    useEffect(() => {
        const stageParam = searchParams.get('stage');
        const pairParam = searchParams.get('pair');
        if (stageParam === null || pairParam === null || playoffPairs.length === 0) {
            return;
        }

        const targetStageIndex = Number(stageParam);
        const targetPairIndex = Number(pairParam);
        const roundParam = searchParams.get('round');
        const targetRound = roundParam !== null ? Number(roundParam) : null;

        highlightedPairRef.current = { stageIndex: targetStageIndex, pairIndex: targetPairIndex, round: targetRound };
        setUrlHighlightPair({ stageIndex: targetStageIndex, pairIndex: targetPairIndex, round: targetRound });

        if (!usesScheduleView) {
            if (stageLabels.length === 0) {
                return;
            }

            const scheduleStageOffset = getScheduleStageOffset();
            const labelStageIndex = targetStageIndex - scheduleStageOffset;
            setActiveBracketStage(resolveKnockoutDisplayStage(labelStageIndex, stageLabels, isMobileKnockoutView));
        }

        const timer = setTimeout(() => {
            const el = document.getElementById(`pair-s${targetStageIndex}-p${targetPairIndex}`);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }, 400);

        // Only open the report dialog when explicitly requested (?report=1)
        const reportParam = searchParams.get('report');
        if (reportParam === '1' && !reportDismissedRef.current) {
            const pair = playoffPairs[targetStageIndex]?.[targetPairIndex];
            if (
                pair &&
                pair.team1 !== 'TBD' &&
                pair.team2 !== 'TBD' &&
                pair.team1 &&
                pair.team2 &&
                pair.gameStatus !== 'Processed' &&
                canReportGameForPair(pair)
            ) {
                const pairId = `${tournamentId}_s${targetStageIndex}_p${targetPairIndex}`;
                setSelectedPairId(pairId);
                if (pair.gameStatus !== 'PartiallyProcessed') {
                    savePairProgress(tournamentId, pairId, null);
                }
                const gameParam = searchParams.get('game');
                setSelectedInitialGameId(
                    gameParam !== null ? Number(gameParam) : getReportModalAnchorGameIndex(pair)
                );
                setSelectedStageIndex(targetStageIndex);
                setSelectedPairIndex(targetPairIndex);
                setShowReportGameModal(true);
            }
        }

        return () => clearTimeout(timer);
    }, [
        searchParams,
        stageLabels,
        playoffPairs,
        tournamentId,
        isLeague,
        isSwiss,
        isChampionsLeague,
        championsLeaguePhase,
        usesScheduleView,
        isMobileKnockoutView
    ]);
    /* eslint-enable react-hooks/exhaustive-deps */

    const normalizeName = (value) =>
        String(value || '')
            .trim()
            .toLowerCase();
    const canViewReportButtonForPair = (pair) => {
        if (!pair) {
            return false;
        }

        if (authCtx.isAdmin) {
            return true;
        }

        const currentUser = normalizeName(authCtx.userNickName);
        if (!currentUser) {
            return false;
        }

        return currentUser === normalizeName(pair.team1) || currentUser === normalizeName(pair.team2);
    };

    const canReportGameForPair = (pair) => {
        if (!canViewReportButtonForPair(pair)) {
            return false;
        }

        // Once processed, only admins can re-report.
        if (pair.gameStatus === 'Processed') {
            return Boolean(authCtx.isAdmin);
        }

        return true;
    };

    const canSchedulePairForPair = (pair) => {
        if (!pair || !canViewReportButtonForPair(pair)) {
            return false;
        }
        if (pair.winner || pair.gameStatus === 'Processed') {
            return false;
        }
        if (pair.team1 === 'TBD' || pair.team2 === 'TBD' || !pair.team1 || !pair.team2) {
            return false;
        }
        return true;
    };

    const recalculatePlayerStars = async ({ attendeeNames = null } = {}) =>
        recalculateSitePlayerStars({ attendeeNames, authFetch, firebaseUrl: FIREBASE_DATABASE_URL });

    // Determine the stage label based on the number of max players
    //TODO when there is a winner move him to the prior stage
    useEffect(() => {
        let labels = [];
        const fetchData = async () => {
            const tournamentResponseName = await lookForTournamentName(tournamentId);

            tournamentName = tournamentResponseName.name;
            setDisplayName(tournamentResponseName.name);
        };

        fetchData();

        const loadStageLabels = async () => {
            try {
                const [loserBracketRes, stageLabelsRes] = await Promise.all([
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/loserBracket.json`),
                    authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/stageLabels.json`)
                ]);

                if (loserBracketRes.ok) {
                    const loserBracketEnabled = await loserBracketRes.json();
                    setHasLoserBracket(loserBracketEnabled === true);
                }

                if (stageLabelsRes.ok) {
                    const storedLabels = await stageLabelsRes.json();
                    if (Array.isArray(storedLabels) && storedLabels.length > 0) {
                        setStageLabels(storedLabels);
                        return;
                    }
                }
            } catch (error) {
                console.error('Failed to load tournament stage labels:', error);
            }

            if (+maxPlayers === 3 || +maxPlayers === 4) {
                labels = ['Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 8) {
                labels = ['Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 16) {
                labels = ['1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 32) {
                labels = ['1/16 Final', '1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
            } else if (+maxPlayers === 64) {
                labels = [
                    '1/32 Final',
                    '1/16 Final',
                    '1/8 Final',
                    'Quarter-final',
                    'Semi-final',
                    'Third Place',
                    'Final'
                ];
            }

            setStageLabels(labels);
        };

        loadStageLabels();

        const fetchPlayoffPairs = async () => {
            let typeData = null;
            let resolvedChampionsPhase = 'group';
            let resolvedSwissPhase = 'swiss';

            try {
                // Detect league tournament type from tournament root
                const typeResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/type.json`
                );
                let manualSeedFromDb = false;
                if (typeResponse.ok) {
                    typeData = await typeResponse.json();
                    const randomBracketRes = await authFetch(
                        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/randomBracket.json`
                    );
                    if (randomBracketRes.ok) {
                        const randomBracket = await randomBracketRes.json();
                        manualSeedFromDb = tournamentUsesManualBracketSeed({
                            type: typeData,
                            randomBracket
                        });
                        setIsManualBracketSeed(manualSeedFromDb);
                    }
                    const scoringModeResponse = await authFetch(
                        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/scheduleScoringMode.json`
                    );
                    if (scoringModeResponse.ok) {
                        const mode = await scoringModeResponse.json();
                        setScheduleScoringMode(mode === 'classic' ? 'classic' : 'restart');
                    }

                    if (typeData === 'league') {
                        setIsLeague(true);
                    }
                    if (typeData === 'cs-swiss') {
                        setIsSwiss(true);
                        setIsCsSwiss(true);
                    }
                    if (isChampionsLeagueType(typeData)) {
                        const twoGroup = isChampionsLeagueTwoGroupType(typeData);
                        setIsChampionsLeague(true);
                        setIsChampionsLeagueTwoGroup(twoGroup);

                        const [phaseRes, groupsRes, groups2Res] = await Promise.all([
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/championsLeaguePhase.json`
                            ),
                            authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/groups.json`),
                            authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/groups2.json`)
                        ]);

                        if (phaseRes.ok) {
                            const phase = await phaseRes.json();
                            const normalizedPhase = normalizeChampionsLeaguePhase(phase, twoGroup);
                            if (
                                normalizedPhase === 'group' ||
                                normalizedPhase === 'group1' ||
                                normalizedPhase === 'group2' ||
                                normalizedPhase === 'knockout'
                            ) {
                                resolvedChampionsPhase = normalizedPhase;
                                setChampionsLeaguePhase(normalizedPhase);
                            }
                        }

                        if (groupsRes.ok) {
                            const groups = await groupsRes.json();
                            if (groups && typeof groups === 'object') {
                                setChampionsGroups(groups);
                                setChampionsGroupLabels(getGroupLabels(Object.keys(groups).length));
                            }
                        }

                        if (groups2Res.ok) {
                            const groups2 = await groups2Res.json();
                            if (groups2 && typeof groups2 === 'object') {
                                setChampionsGroups2(groups2);
                                setChampionsGroup2Labels(getGroupLabels(Object.keys(groups2).length));
                            }
                        }
                    }
                    if (typeData === 'swiss' || typeData === 'cs-swiss') {
                        setIsSwiss(true);

                        const [
                            currentRoundRes,
                            totalRoundsRes,
                            swissPhaseRes,
                            swissWinTargetRes,
                            swissLossLimitRes,
                            swissRoundDeadlinesRes
                        ] = await Promise.all([
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissCurrentRound.json`
                            ),
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissTotalRounds.json`
                            ),
                            authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissPhase.json`),
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissWinTarget.json`
                            ),
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissLossLimit.json`
                            ),
                            authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissRoundDeadlines.json`
                            )
                        ]);

                        if (currentRoundRes.ok) {
                            const currentRound = await currentRoundRes.json();
                            if (Number.isFinite(Number(currentRound))) {
                                setSwissCurrentRound(Number(currentRound));
                            }
                        }

                        if (totalRoundsRes.ok) {
                            const totalRounds = await totalRoundsRes.json();
                            if (Number.isFinite(Number(totalRounds))) {
                                setSwissTotalRounds(Number(totalRounds));
                            }
                        }
                        if (swissPhaseRes.ok) {
                            const phase = await swissPhaseRes.json();
                            if (phase === 'swiss' || phase === 'playoffs') {
                                resolvedSwissPhase = phase;
                                setSwissPhase(phase);
                            }
                        }
                        if (swissWinTargetRes.ok) {
                            const target = await swissWinTargetRes.json();
                            if (Number.isFinite(Number(target))) {
                                setSwissWinTarget(Number(target));
                            }
                        }
                        if (swissLossLimitRes.ok) {
                            const limit = await swissLossLimitRes.json();
                            if (Number.isFinite(Number(limit))) {
                                setSwissLossLimit(Number(limit));
                            }
                        }
                        if (swissRoundDeadlinesRes.ok) {
                            const deadlines = await swissRoundDeadlinesRes.json();
                            setSwissRoundDeadlines(deadlines && typeof deadlines === 'object' ? deadlines : {});
                        }
                    }
                }

                let fetchedTournamentPlayers = [];

                // Fetch registered players for pre-start standings
                const playersResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players.json`
                );
                if (playersResponse.ok) {
                    const playersData = await playersResponse.json();
                    if (playersData) {
                        playersObj = playersData;
                        fetchedTournamentPlayers = Object.values(playersData);
                        const names = getBracketGenerationPlayerList(playersData).map((p) => p.name);
                        setRegisteredPlayerNames(names);
                    }
                }

                const bracketResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/.json`
                );

                if (bracketResponse.ok) {
                    const data = await bracketResponse.json();
                    if (data) {
                        const valuesArray = Object.values(data);

                        let playoffPairsDetermined = data?.playoffPairs;
                        if (!playoffPairsDetermined) {
                            playoffPairsDetermined = valuesArray[0]?.playoffPairs;
                        }

                        const normalizedPairs = normalizePlayoffPairs(playoffPairsDetermined);
                        let repairedChampionsKnockoutBo2 = false;
                        let repairedSwissByes = false;

                        if (typeData === 'swiss' && Array.isArray(normalizedPairs[0])) {
                            const gameType = normalizeGameType(normalizedPairs[0]?.[0]?.type || 'bo-1');
                            const repaired = repairSwissByePairs(
                                normalizedPairs[0],
                                fetchedTournamentPlayers,
                                gameType
                            );
                            if (repaired.repaired) {
                                normalizedPairs[0] = repaired.pairs;
                                repairedSwissByes = true;
                            }
                        }

                        if (isChampionsLeagueType(typeData) && resolvedChampionsPhase === 'knockout') {
                            normalizedPairs.forEach((stage) => {
                                if (!Array.isArray(stage)) {
                                    return;
                                }
                                stage.forEach((pair, pairIndex) => {
                                    if (pair?.group) {
                                        return;
                                    }
                                    const repaired = repairChampionsLeagueKnockoutPair(pair);
                                    if (repaired.repaired) {
                                        stage[pairIndex] = repaired.pair;
                                        repairedChampionsKnockoutBo2 = true;
                                    }
                                });
                            });
                        }

                        for (const round of normalizedPairs) {
                            if (!Array.isArray(round)) {
                                continue;
                            }
                            for (const pair of round) {
                                if (pair.games && Array.isArray(pair.games)) {
                                    pair.games = pair.games.map((g) => {
                                        if (g && g.progress) {
                                            const {
                                                restoreProgressFieldsFromNested
                                            } = require('./progress/gameProgressApi');

                                            const restored = restoreProgressFieldsFromNested(g);
                                            return updateGameStatusForPartialProgress(restored);
                                        }
                                        return g;
                                    });
                                }
                            }
                        }

                        if (repairedChampionsKnockoutBo2 || repairedSwissByes) {
                            await authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                                {
                                    method: 'PUT',
                                    body: JSON.stringify(normalizedPairs),
                                    headers: { 'Content-Type': 'application/json' }
                                }
                            );
                        }

                        setPlayoffPairs(normalizedPairs);
                        setUsesScheduleView(
                            typeData === 'cs-swiss' && resolvedSwissPhase === 'playoffs'
                                ? false
                                : inferScheduleView({
                                      type: typeData,
                                      playoffPairs: normalizedPairs,
                                      maxPlayers,
                                      championsLeaguePhase: resolvedChampionsPhase,
                                      isChampionsLeague: isChampionsLeagueType(typeData),
                                      isChampionsLeagueTwoGroup: isChampionsLeagueTwoGroupType(typeData)
                                  })
                        );
                    } else if (typeData === 'league' || typeData === 'swiss' || typeData === 'cs-swiss') {
                        setUsesScheduleView(true);
                    }
                } else {
                    console.log('Failed to fetch playoff pairs');
                }
            } catch (error) {
                console.error('Error fetching playoff pairs:', error);
            } finally {
                setIsTournamentMetaLoading(false);
            }
        };

        fetchPlayoffPairs();
    }, [tournamentId, maxPlayers, tournamentStatus]);

    const handleShowStats = async (team1, team2) => {
        setStats({ playerA: team1, playerB: team2 });
        setStatsLoading(true);
        setShowStats(true);

        try {
            const statsData = await fetchHeadToHeadStats(team1, team2, {
                authFetch,
                firebaseUrl: FIREBASE_DATABASE_URL,
                playoffPairs
            });
            setStats(statsData);
        } catch (error) {
            console.error('Error loading head-to-head stats:', error);
            setShowStats(false);
            setStats(null);
            alert('Could not load head-to-head stats.');
        } finally {
            setStatsLoading(false);
        }
    };

    const handleCloseStats = () => {
        setShowStats(false);
        setStatsLoading(false);
        setStats(null);
    };

    const getWinner = (pair) => {
        const score1 = pair.type === 'bo-3' ? parseInt(pair.score1) : parseInt(pair.score1) || 0;
        const score2 = pair.type === 'bo-3' ? parseInt(pair.score2) : parseInt(pair.score2) || 0;

        if (pair.type === 'bo-3') {
            if (+score1 === 2 && +score2 < 2) {
                pair.winner = pair.team1;
            } else if (+score2 === 2 && +score1 < 2) {
                pair.winner = pair.team2;
            } else {
                pair.winner = '';
            }
        } else if (pair.type === 'bo-1') {
            if (+score1 > +score2) {
                pair.winner = pair.team1;
                pair.gameWinner = pair.castle1;
            } else if (+score1 < +score2) {
                pair.winner = pair.team2;
                pair.gameWinner = pair.castle2;
            } else {
                return 'Tie';
            }
        }
        // pair.gameStatus = pair.gameStatus !== 'Finished' ? 'Finished' : 'Not Started';
        if (pair.winner && pair.gameStatus !== 'Processed') {
            if (pair.type === 'bo-3') {
                let results = ['2-0', '2-1', '1-2', '0-2'];
                let combinedScore = `${score1}-${score2}`;

                if (results.includes(combinedScore)) {
                    pair.gameStatus = 'Finished';
                }
            } else {
                pair.gameStatus = 'Finished';
            }
        }
    };

    const loadTournamentDataForSeeding = async () => {
        const tournamentResponseGET = await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`,
            { method: 'GET' }
        );
        if (!tournamentResponseGET.ok) {
            throw new Error('Failed to load tournament data');
        }
        const data = await tournamentResponseGET.json();
        playersObj = data.players || playersObj;
        return data;
    };

    const handleManualBracketShufflePreview = async () => {
        if (isSeedingManualBracket) {
            return;
        }
        setIsSeedingManualBracket(true);
        try {
            const data = await loadTournamentDataForSeeding();
            const { playoffPairs: generatedPairs, stageLabels: generatedLabels } = buildManualKickoffBracket(
                data,
                playersObj
            );
            if (!Array.isArray(generatedPairs) || generatedPairs.length === 0) {
                alert('Could not generate bracket. Check that confirmed players fill the cup.');
                return;
            }

            const normalizedPairs = normalizePlayoffPairs(generatedPairs);
            setManualSeedPreviewPairs(normalizedPairs);
            if (Array.isArray(generatedLabels) && generatedLabels.length > 0) {
                setStageLabels(generatedLabels);
            }
        } catch (error) {
            console.error('Manual bracket shuffle failed:', error);
            alert(error.message || 'Failed to shuffle bracket');
        } finally {
            setIsSeedingManualBracket(false);
        }
    };

    const handleManualBracketCommit = async () => {
        if (isCommittingManualBracket || !manualSeedPreviewPairs?.length) {
            return;
        }
        setIsCommittingManualBracket(true);
        try {
            const data = await loadTournamentDataForSeeding();

            const rosterCheck = validateBracketStartRoster(data, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }

            const confirmRecalculateStars = confirmWindow(
                `Recalculate and freeze stars for tournament attendees?\n\nSite stars refresh now; roster stars stay frozen until the cup finishes.\n\nContinue?`
            );

            try {
                const result = await refreshAndFreezeTournamentStars(tournamentId, playersObj, {
                    recalculate: confirmRecalculateStars,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = result.players;
                if (confirmRecalculateStars) {
                    alert('Tournament stars recalculated and frozen for this cup.');
                }
            } catch (error) {
                console.error('Error freezing tournament stars:', error);
                alert('Error freezing tournament stars: ' + error.message);
                return;
            }

            try {
                const snapshotResult = await snapshotLeaderboardRanks();
                if (!snapshotResult.success) {
                    console.error('Failed to snapshot leaderboard:', snapshotResult.error);
                }
            } catch (error) {
                console.error('Error during leaderboard snapshot:', error);
            }

            const labelsForSave = stageLabels;
            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(manualSeedPreviewPairs),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save bracket to the database');
            }

            if (Array.isArray(labelsForSave) && labelsForSave.length > 0) {
                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/stageLabels.json`, {
                    method: 'PUT',
                    body: JSON.stringify(labelsForSave),
                    headers: { 'Content-Type': 'application/json' }
                });
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`, {
                method: 'PUT',
                body: JSON.stringify('Started!'),
                headers: { 'Content-Type': 'application/json' }
            });

            setPlayoffPairs(manualSeedPreviewPairs);
            setManualSeedPreviewPairs(null);
            setStartTournament(false);
        } catch (error) {
            console.error('Manual bracket commit failed:', error);
            alert(error.message || 'Failed to start bracket');
        } finally {
            setIsCommittingManualBracket(false);
        }
    };

    const handleStartTournament = async () => {
        console.log('handleStartTournament called');

        const tournamentResponseGET = await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`,
            {
                method: 'GET'
            }
        );
        if (tournamentResponseGET.ok) {
            const data = await tournamentResponseGET.json();
            console.log('Tournament data:', data);
            // const playoffsGames = data.tournamentPlayoffGames;
            // const tournamentPlayoffGamesFinal = data.tournamentPlayoffGamesFinal;
            const randomBrackets = data.type === 'league' || data.type === 'swiss' ? false : data.randomBracket;
            playersObj = data.players;
            console.log('playersObj:', playersObj);

            if (tournamentUsesManualBracketSeed(data)) {
                setIsManualBracketSeed(true);
                return;
            }

            // Refresh site stars then freeze them on the roster for the whole cup
            const confirmRecalculateStars = confirmWindow(
                `Recalculate and freeze stars for tournament attendees?\n\nSite stars refresh now; roster stars stay frozen until the cup finishes.\n\nContinue?`
            );

            try {
                const result = await refreshAndFreezeTournamentStars(tournamentId, playersObj, {
                    recalculate: confirmRecalculateStars,
                    authFetch,
                    firebaseUrl: FIREBASE_DATABASE_URL
                });
                playersObj = result.players;
                console.log(
                    `Tournament stars frozen. Updated ${result.updatedCount || 0} site profiles; roster stamped.`
                );
                if (confirmRecalculateStars) {
                    alert('Tournament stars recalculated and frozen for this cup.');
                }
            } catch (error) {
                console.error('Error freezing tournament stars:', error);
                alert('Error freezing tournament stars: ' + error.message);
                return;
            }

            const rosterCheck = validateBracketStartRoster(data, playersObj);
            if (!rosterCheck.valid) {
                alert(rosterCheck.message);
                return;
            }

            setStartTournament(true);

            // Automatically snapshot current leaderboard rankings before tournament starts
            try {
                const snapshotResult = await snapshotLeaderboardRanks();
                if (snapshotResult.success) {
                    console.log(
                        `Leaderboard snapshot taken: ${snapshotResult.successCount} players, ${snapshotResult.errorCount} errors`
                    );
                } else {
                    console.error('Failed to snapshot leaderboard:', snapshotResult.error);
                }
            } catch (error) {
                console.error('Error during leaderboard snapshot:', error);
            }

            // Prepare the tournament data
            console.log('Random Brackets setting:', randomBrackets);
            console.log('Should open spinning wheel?', !randomBrackets);
            if (randomBrackets && usesLiveDraw(data)) {
                console.log('Opening live bracket draw...');
                setSpinningWheelMode(isChampionsLeagueType(data.type) ? 'champions-league' : 'kickoff');
                setIsLiveDrawOpen(true);
            } else if (isChampionsLeagueType(data.type)) {
                const playerList = getBracketGenerationPlayerList(playersObj);
                const prepared = prepareChampionsLeagueGroupStage(playerList, data, { shuffle: true });
                if (!prepared.validation.valid) {
                    alert(prepared.validation.message);
                    return;
                }

                const isTwoGroup = isChampionsLeagueTwoGroupType(data.type);
                const bracketRes = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify([prepared.groupPairs]),
                        headers: { 'Content-Type': 'application/json' }
                    }
                );
                if (!bracketRes.ok) {
                    alert('Failed to save group stage matches');
                    return;
                }

                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/groups.json`, {
                    method: 'PUT',
                    body: JSON.stringify(prepared.groups),
                    headers: { 'Content-Type': 'application/json' }
                });
                await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/championsLeaguePhase.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(isTwoGroup ? 'group1' : 'group'),
                        headers: { 'Content-Type': 'application/json' }
                    }
                );
                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`, {
                    method: 'PUT',
                    body: JSON.stringify('Started!'),
                    headers: { 'Content-Type': 'application/json' }
                });

                setIsChampionsLeague(true);
                setIsChampionsLeagueTwoGroup(isTwoGroup);
                setChampionsLeaguePhase(isTwoGroup ? 'group1' : 'group');
                setChampionsGroups(prepared.groups);
                setChampionsGroupLabels(getGroupLabels(prepared.groupCount));
                setPlayoffPairs([prepared.groupPairs]);
            }
        }
    };

    const confirmWindow = (message) => {
        console.log('Auto-confirmed:', message);
        return true;
    };

    const persistTournamentWinnerSlot = async (winnerKey, playerName) => {
        if (isPlaceholderWinnerName(playerName) || !winnerKey) {
            return false;
        }

        await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/winners/${winnerKey}.json`, {
            method: 'PUT',
            body: JSON.stringify(playerName),
            headers: { 'Content-Type': 'application/json' }
        });
        return true;
    };

    const ensureThirdPlaceWinnerRecorded = async (playerName) => {
        if (isPlaceholderWinnerName(playerName)) {
            return false;
        }

        const wrote = await persistTournamentWinnerSlot('3rd place', playerName);
        if (wrote) {
            console.log(`Tournament 3rd place winner recorded: ${playerName}`);
        }
        return wrote;
    };

    const handleScoreChange = (stageName, pairIndex, teamIndex, newScore) => {
        // Resolve the storage index from the tournament's actual stage labels so all
        // bracket sizes and double-elimination stages (WB Final, LB R1, ...) are supported
        const stage = getStorageIndexForStageLabel(stageName);

        if (stage === -1) {
            console.error(`Invalid stage name: ${stageName}`);
            return;
        }

        setPlayoffPairs((prevPairs) => {
            const updatedPairs = [...prevPairs];
            const pair = updatedPairs[stage][pairIndex];

            if (teamIndex === 1) {
                pair.score1 = newScore;
            } else if (teamIndex === 2) {
                pair.score2 = newScore;
            }

            if (pair.score1 && pair.score2) {
                getWinner(pair);
                console.log('FINALLY', pair);
            }
            return updatedPairs;
        });
    };

    function renderShowStatsButton(team1, team2, onShowStats) {
        // Only show button if both players are determined (not TBD)
        if (team1 === 'TBD' || team2 === 'TBD' || !team1 || !team2) {
            return null;
        }

        return (
            <button
                type="button"
                className={classes.knockoutStatsBtn}
                onClick={() => onShowStats(team1, team2)}
                title="Show head-to-head stats"
                aria-label="Show head-to-head stats"
            >
                ?
            </button>
        );
    }

    const handleGetAvailableCastles = async () => {
        let castles = await fetchCastlesList();
        console.log('castles', castles);

        const result = getAvailableCastles(castles);
        setAvailableCastles(result);
        setShowCastlesModal(true);
    };

    //TODO: implement the getAvailableCastles function to filter castles based on the number of games played
    function getAvailableCastles(castles) {
        return calculateAvailableCastlesFromBracket(castles, playoffPairs);
    }

    const onStartTournament = async (bracket) => {
        console.log('Tournament ID:', tournamentId);
        console.log('Tournament Bracket:', bracket);

        const isBracketComplete =
            spinningWheelMode === 'champions-league'
                ? isGroupDrawGridComplete(bracket)
                : bracket.every((pair) => pair[0] !== 'TBD' && pair[1] !== 'TBD');

        if (!isBracketComplete) {
            console.error('Bracket is not complete. Please fill all slots.');
            return;
        }

        if (spinningWheelMode === 'champions-league') {
            try {
                const tournamentResponseGET = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`,
                    { method: 'GET' }
                );
                if (!tournamentResponseGET.ok) {
                    throw new Error('Failed to fetch tournament data');
                }

                const tournamentData = await tournamentResponseGET.json();
                const playerList = getBracketGenerationPlayerList(tournamentData.players);
                const prepared = prepareChampionsLeagueFromDrawGrid(bracket, tournamentData, playerList);

                if (!prepared.validation.valid) {
                    alert(prepared.validation.message);
                    return;
                }

                const bracketRes = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify([prepared.groupPairs]),
                        headers: { 'Content-Type': 'application/json' }
                    }
                );
                if (!bracketRes.ok) {
                    throw new Error('Failed to save group stage matches');
                }

                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/groups.json`, {
                    method: 'PUT',
                    body: JSON.stringify(prepared.groups),
                    headers: { 'Content-Type': 'application/json' }
                });
                const isTwoGroup = isChampionsLeagueTwoGroupType(tournamentData.type);
                await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/championsLeaguePhase.json`,
                    {
                        method: 'PUT',
                        body: JSON.stringify(isTwoGroup ? 'group1' : 'group'),
                        headers: { 'Content-Type': 'application/json' }
                    }
                );
                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`, {
                    method: 'PUT',
                    body: JSON.stringify('Started!'),
                    headers: { 'Content-Type': 'application/json' }
                });

                setIsChampionsLeague(true);
                setIsChampionsLeagueTwoGroup(isTwoGroup);
                setChampionsLeaguePhase(isTwoGroup ? 'group1' : 'group');
                setChampionsGroups(prepared.groups);
                setChampionsGroupLabels(getGroupLabels(prepared.groupCount));
                setPlayoffPairs([prepared.groupPairs]);
                setIsLiveDrawOpen(false);
                setSpinningWheelMode('kickoff');
            } catch (error) {
                console.error('Error starting Champions League from wheel:', error);
                alert('Error starting Champions League: ' + error.message);
            }
            return;
        }

        // Calculate stage labels based on maxPlayers
        let currentStageLabels = [];
        if (+maxPlayers === 3 || +maxPlayers === 4) {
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

        // Fetch tournament data to get playoff games settings
        let tournamentPlayoffGames = 'bo-1';
        try {
            const tournamentResponseGET = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`,
                {
                    method: 'GET'
                }
            );
            if (tournamentResponseGET.ok) {
                const tournamentData = await tournamentResponseGET.json();
                tournamentPlayoffGames = normalizeGameType(tournamentData.tournamentPlayoffGames || 'bo-1');
            }
        } catch (error) {
            console.error('Error fetching tournament data:', error);
        }

        // Determine number of games based on bo-1 or bo-3
        const numGames = getGamesPerMatch(tournamentPlayoffGames);
        const gameType = tournamentPlayoffGames;

        // Format bracket pairs with player data following the exact structure
        const formattedBracket = bracket.map((pair) => {
            const player1 = Object.values(playersObj).find((p) => p.name === pair[0]);
            const player2 = Object.values(playersObj).find((p) => p.name === pair[1]);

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

            // Create games array based on tournament type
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
                type: gameType,
                winner: null,
                color1: 'red',
                color2: 'blue'
            };
        });

        try {
            // Create the full bracket structure with all stages
            const fullBracketStructure = [formattedBracket]; // Stage 0: Quarter-final

            // Add empty stages for Semi-final, Third Place, and Final with placeholder objects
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
                    pairsInStage = 1; // Default fallback
                }

                for (let j = 0; j < pairsInStage; j++) {
                    const emptyGames = Array.from({ length: numGames }, (_, index) => ({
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
                        type: gameType,
                        winner: null,
                        color1: 'red',
                        color2: 'blue'
                    });
                }

                fullBracketStructure.push(stageGames);
            }

            console.log('Full bracket structure to be posted:', JSON.stringify(fullBracketStructure, null, 2));
            console.log('Stage labels:', currentStageLabels);
            console.log('Number of stages:', fullBracketStructure.length);

            const tournamentResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(fullBracketStructure),
                    headers: {
                        'Content-Type': 'application/json'
                    }
                }
            );

            if (tournamentResponse.ok) {
                console.log('Tournament Bracket Updated successfully!');
                // Update tournament status
                await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`, {
                    method: 'PUT',
                    body: JSON.stringify('Started!'),
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });
                console.log('Tournament successfully started!');
                setIsLiveDrawOpen(false);

                // Fetch and update playoff pairs instead of reloading
                const bracketResponse = await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`
                );
                if (bracketResponse.ok) {
                    const updatedPairs = await bracketResponse.json();
                    console.log('Fetched updated playoff pairs:', updatedPairs);
                    setPlayoffPairs(updatedPairs);
                }
            } else {
                console.error('Failed to update tournament bracket');
            }
        } catch (error) {
            console.error('Error updating tournament:', error);
        }
    };

    const handleFinishLeague = async () => {
        if (isFinishingTournament) {
            return;
        }

        const pairs = playoffPairs[0] || [];
        const allDone = pairs.length > 0 && pairs.every((p) => p.winner);
        if (!allDone) {
            alert('Not all matches have been completed yet.');
            return;
        }

        // Compute standings (same logic as LeagueBracket)
        const standingsMap = {};
        const isPlaceholderPlayer = (name) => !name || name === 'TBD' || name === 'BYE';
        pairs.forEach((pair) => {
            if (!isPlaceholderPlayer(pair.team1) && !standingsMap[pair.team1]) {
                standingsMap[pair.team1] = { played: 0, wins: 0, draws: 0, losses: 0, points: 0 };
            }
            if (!isPlaceholderPlayer(pair.team2) && !standingsMap[pair.team2]) {
                standingsMap[pair.team2] = { played: 0, wins: 0, draws: 0, losses: 0, points: 0 };
            }
            if (pair.winner) {
                if (pair.isBye || pair.team2 === 'BYE') {
                    standingsMap[pair.team1].played++;
                    standingsMap[pair.team1].wins++;
                    standingsMap[pair.team1].points += 3;
                    return;
                }
                standingsMap[pair.team1].played++;
                standingsMap[pair.team2].played++;
                if (pair.winner === 'draw') {
                    standingsMap[pair.team1].draws++;
                    standingsMap[pair.team1].points += 1;
                    standingsMap[pair.team2].draws++;
                    standingsMap[pair.team2].points += 1;
                } else if (pair.winner === pair.team1) {
                    standingsMap[pair.team1].wins++;
                    standingsMap[pair.team1].points += pair.type === 'bo-2' ? 2 : 3;
                    standingsMap[pair.team2].losses++;
                } else {
                    standingsMap[pair.team2].wins++;
                    standingsMap[pair.team2].points += pair.type === 'bo-2' ? 2 : 3;
                    standingsMap[pair.team1].losses++;
                }
            }
        });
        const standings = Object.entries(standingsMap)
            .filter(([name]) => !isPlaceholderPlayer(name))
            .map(([name, s]) => ({ name, ...s }))
            .sort(compareStandingsWithHeadToHead(pairs));

        const first = standings[0]?.name;
        const second = standings[1]?.name;
        const third = standings[2]?.name;

        if (!first) {
            alert('Unable to determine standings. Cannot finish league.');
            return;
        }

        const standingsSummary = standings
            .slice(0, 3)
            .map((s, i) => {
                const drawPart = s.draws > 0 ? ` / ${s.draws}D` : '';
                return `${i + 1}. ${s.name} — ${s.points} pts (${s.wins}W${drawPart} / ${s.losses}L)`;
            })
            .join('\n');

        const finishLabel = isSwiss ? 'Swiss tournament' : 'league';
        const confirmed = window.confirm(
            `Final Standings:\n\n${standingsSummary}\n\nDistribute prizes and mark ${finishLabel} as finished?`
        );
        if (!confirmed) {
            return;
        }

        setIsFinishingTournament(true);
        try {
            const prizes = await pullTournamentPrizes(tournamentId);
            if (!prizes || typeof prizes !== 'object') {
                alert('Could not load prize data. Aborting.');
                return;
            }

            const tName = tournamentName || 'Unknown Tournament';

            const placements = [
                { place: '1st Place', name: first, winnerKey: '1st place' },
                { place: '2nd Place', name: second, winnerKey: '2nd place' },
                { place: '3rd Place', name: third, winnerKey: '3rd place' }
            ];

            for (const { place, name, winnerKey } of placements) {
                if (!name) {
                    continue;
                }
                const prizeAmount = prizes[place];
                if (!prizeAmount) {
                    continue;
                }

                const userId = await lookForUserId(name);
                const userRecord = await loadUserById(userId);
                if (!userRecord || typeof userRecord !== 'object') {
                    console.error(`Failed to load user record for ${place}: ${name}`);
                    continue;
                }

                const currentTotal = await getPlayerPrizeTotal(userId);
                userRecord.totalPrize = +currentTotal + +prizeAmount;
                if (!Array.isArray(userRecord.prizes)) {
                    userRecord.prizes = [];
                }
                userRecord.prizes.push({ tournamentName: tName, place, prizeAmount });

                await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(userRecord)
                });
                await authFetch(
                    `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/winners/${winnerKey}.json`,
                    {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(name)
                    }
                );
            }

            const res = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`, {
                method: 'PUT',
                body: JSON.stringify('Tournament Finished'),
                headers: { 'Content-Type': 'application/json' }
            });
            if (!res.ok) {
                alert('Failed to update tournament status.');
                return;
            }

            try {
                await recalculatePlayerStars();
            } catch (e) {
                console.warn('Star recalculation failed', e);
            }
            try {
                await snapshotLeaderboardRanks();
            } catch (e) {
                console.warn('Leaderboard snapshot failed', e);
            }
            await syncSeasonCupPointsQuietly();

            alert('League finished! Prizes distributed and status updated.');
            window.location.reload();
        } catch (error) {
            console.error('Error finishing league:', error);
            alert('Error finishing league: ' + error.message);
        } finally {
            setIsFinishingTournament(false);
        }
    };

    const handleGenerateNextSwissRound = async () => {
        if (!canManageSwiss) {
            alert('Only the tournament owner or an admin can generate the next Swiss round.');
            return;
        }

        const pairs = playoffPairs[0] || [];
        if (!isSwissRoundComplete(pairs, swissCurrentRound)) {
            alert(`Round ${swissCurrentRound} is not complete yet.`);
            return;
        }

        if (!isCsSwiss && swissCurrentRound >= swissTotalRounds) {
            alert('All Swiss rounds have already been generated.');
            return;
        }

        if (isCsSwiss && isCsSwissComplete(pairs, registeredPlayerNames, swissWinTarget, swissLossLimit)) {
            alert('CS Swiss is complete. Start playoffs instead.');
            return;
        }

        const nextRound = swissCurrentRound + 1;
        const confirmed = window.confirm(`Generate pairings for round ${nextRound} of ${swissTotalRounds}?`);
        if (!confirmed) {
            return;
        }

        try {
            const tournamentResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`
            );
            if (!tournamentResponse.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await tournamentResponse.json();
            const gameType = normalizeGameType(tournamentData.tournamentPlayoffGames || 'bo-1');
            const playerList = getBracketGenerationPlayerList(tournamentData.players);

            const nextPairs = isCsSwiss
                ? generateNextCsSwissRoundPairings(
                      playerList,
                      pairs,
                      nextRound,
                      gameType,
                      swissWinTarget,
                      swissLossLimit
                  )
                : generateNextSwissRoundPairings(playerList, pairs, nextRound, gameType);
            const updatedPairs = [...pairs, ...nextPairs];

            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify([updatedPairs]),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save Swiss pairings');
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissCurrentRound.json`, {
                method: 'PUT',
                body: JSON.stringify(nextRound),
                headers: { 'Content-Type': 'application/json' }
            });

            const nextDeadline = createSwissRoundDeadline();
            await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissRoundDeadlines/${nextRound}.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(nextDeadline),
                    headers: { 'Content-Type': 'application/json' }
                }
            );

            setPlayoffPairs([updatedPairs]);
            setSwissCurrentRound(nextRound);
            setSwissRoundDeadlines((prev) => ({
                ...prev,
                [nextRound]: nextDeadline
            }));
            alert(`Round ${nextRound} generated (${nextPairs.length} matches).`);
        } catch (error) {
            console.error('Error generating Swiss round:', error);
            alert('Error generating Swiss round: ' + error.message);
        }
    };

    const handleStartCsSwissPlayoffs = async () => {
        if (!canManageSwiss) {
            alert('Only the tournament owner or an admin can start CS Swiss playoffs.');
            return;
        }

        const swissPairs = playoffPairs[0] || [];
        if (!isCsSwissComplete(swissPairs, registeredPlayerNames, swissWinTarget, swissLossLimit)) {
            alert('CS Swiss is not complete yet. Players must reach 3 wins or 3 losses first.');
            return;
        }

        const confirmed = window.confirm('Start CS Swiss playoffs with qualified players?');
        if (!confirmed) {
            return;
        }

        try {
            const tournamentResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`
            );
            if (!tournamentResponse.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await tournamentResponse.json();
            const swissGameType = normalizeGameType(tournamentData.tournamentPlayoffGames || 'bo-1');
            const playoffType = normalizeGameType(tournamentData.tournamentPlayoffGamesKnockout || swissGameType);
            const finalType = normalizeGameType(tournamentData.tournamentPlayoffGamesFinal || playoffType);
            const thirdPlaceType = normalizeGameType(tournamentData.tournamentPlayoffGamesThirdPlace || playoffType);
            const playerList = getBracketGenerationPlayerList(tournamentData.players);
            const generated = generateCsSwissPlayoffStages(swissPairs, playerList, {
                playoffType,
                finalType,
                thirdPlaceType,
                winTarget: swissWinTarget,
                lossLimit: swissLossLimit
            });

            if (!generated.valid) {
                alert(generated.message);
                return;
            }

            const updatedPairs = [swissPairs, ...generated.stages];
            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(updatedPairs),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save CS Swiss playoffs');
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/swissPhase.json`, {
                method: 'PUT',
                body: JSON.stringify('playoffs'),
                headers: { 'Content-Type': 'application/json' }
            });
            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/stageLabels.json`, {
                method: 'PUT',
                body: JSON.stringify(generated.stageLabels),
                headers: { 'Content-Type': 'application/json' }
            });

            setPlayoffPairs(updatedPairs);
            setStageLabels(generated.stageLabels);
            setSwissPhase('playoffs');
            setUsesScheduleView(false);
            setActiveBracketStage(0);
            alert('CS Swiss playoffs started.');
        } catch (error) {
            console.error('Error starting CS Swiss playoffs:', error);
            alert('Error starting CS Swiss playoffs: ' + error.message);
        }
    };

    const handleStartChampionsSecondGroup = async () => {
        const group1Pairs = playoffPairs[0] || [];
        if (!isChampionsLeagueGroupStageComplete(group1Pairs, 1)) {
            alert('First group stage is not complete yet.');
            return;
        }

        const summary = Object.entries(championsGroups)
            .map(([groupLabel]) => {
                const qualified = getQualifiedPlayers(championsGroups, group1Pairs, scheduleScoringMode, 1).filter(
                    (player) => player.group === groupLabel
                );
                return `Group ${groupLabel}: ${qualified.map((player) => `${player.place}. ${player.name}`).join(', ')}`;
            })
            .join('\n');

        const confirmed = window.confirm(
            `Draw second group stage with these qualifiers?\n\n${summary}\n\nGenerate second group stage?`
        );
        if (!confirmed) {
            return;
        }

        try {
            const tournamentResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`
            );
            if (!tournamentResponse.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await tournamentResponse.json();
            const prepared = prepareChampionsLeagueSecondGroupStage(
                championsGroups,
                group1Pairs,
                tournamentData,
                scheduleScoringMode
            );

            if (!prepared.validation.valid) {
                alert(prepared.validation.message);
                return;
            }

            const updatedPairs = [group1Pairs, prepared.group2Pairs];

            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(updatedPairs),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save second group stage');
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/groups2.json`, {
                method: 'PUT',
                body: JSON.stringify(prepared.groups2),
                headers: { 'Content-Type': 'application/json' }
            });

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/championsLeaguePhase.json`, {
                method: 'PUT',
                body: JSON.stringify('group2'),
                headers: { 'Content-Type': 'application/json' }
            });

            setPlayoffPairs(updatedPairs);
            setChampionsGroups2(prepared.groups2);
            setChampionsGroup2Labels(getGroupLabels(prepared.groupCount));
            setChampionsLeaguePhase('group2');
            setUsesScheduleView(true);
            setActiveBracketStage(0);
            alert('Second group stage started!');
        } catch (error) {
            console.error('Error starting second group stage:', error);
            alert('Error starting second group stage: ' + error.message);
        }
    };

    const handleStartChampionsKnockout = async () => {
        const group1Pairs = playoffPairs[0] || [];
        const group2Pairs = playoffPairs[1] || [];
        const usingSecondGroup = isChampionsLeagueTwoGroup;
        const activeGroupPairs = usingSecondGroup ? group2Pairs : group1Pairs;
        const activeGroups = usingSecondGroup ? championsGroups2 : championsGroups;
        const activeGroupPhase = usingSecondGroup ? 2 : null;

        if (!isChampionsLeagueGroupStageComplete(activeGroupPairs, activeGroupPhase)) {
            alert(usingSecondGroup ? 'Second group stage is not complete yet.' : 'Group stage is not complete yet.');
            return;
        }

        const summary = Object.entries(activeGroups)
            .map(([groupLabel]) => {
                const qualified = getQualifiedPlayers(
                    activeGroups,
                    activeGroupPairs,
                    scheduleScoringMode,
                    activeGroupPhase
                ).filter((player) => player.group === groupLabel);
                return `Group ${groupLabel}: ${qualified.map((player) => `${player.place}. ${player.name}`).join(', ')}`;
            })
            .join('\n');

        const confirmed = window.confirm(
            `Start knockout stage with these qualifiers?\n\n${summary}\n\nGenerate knockout bracket?`
        );
        if (!confirmed) {
            return;
        }

        try {
            const tournamentResponse = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/.json`
            );
            if (!tournamentResponse.ok) {
                throw new Error('Failed to fetch tournament data');
            }

            const tournamentData = await tournamentResponse.json();
            const qualifiers = getQualifiedPlayers(
                activeGroups,
                activeGroupPairs,
                scheduleScoringMode,
                activeGroupPhase
            );
            const knockoutSize = getKnockoutPlayerCountForType(tournamentData.type, tournamentData.maxPlayers);
            const gameType = normalizeChampionsLeagueKnockoutGameType(tournamentData.tournamentPlayoffGamesKnockout);
            const finalGameType = normalizeChampionsLeagueKnockoutGameType(
                tournamentData.tournamentPlayoffGamesFinal,
                gameType
            );
            const thirdPlaceGameType = normalizeChampionsLeagueKnockoutGameType(
                tournamentData.tournamentPlayoffGamesThirdPlace,
                gameType
            );
            const knockoutStages = generateKnockoutBracketStages(
                qualifiers,
                knockoutSize,
                gameType,
                finalGameType,
                thirdPlaceGameType
            );
            const updatedPairs = usingSecondGroup
                ? [group1Pairs, group2Pairs, ...knockoutStages]
                : [group1Pairs, ...knockoutStages];
            const knockoutLabels = computeStageLabels(knockoutSize);

            const bracketRes = await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(updatedPairs),
                    headers: { 'Content-Type': 'application/json' }
                }
            );
            if (!bracketRes.ok) {
                throw new Error('Failed to save knockout bracket');
            }

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/championsLeaguePhase.json`, {
                method: 'PUT',
                body: JSON.stringify('knockout'),
                headers: { 'Content-Type': 'application/json' }
            });

            await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/stageLabels.json`, {
                method: 'PUT',
                body: JSON.stringify(knockoutLabels),
                headers: { 'Content-Type': 'application/json' }
            });

            setPlayoffPairs(updatedPairs);
            setStageLabels(knockoutLabels);
            setChampionsLeaguePhase('knockout');
            setUsesScheduleView(
                inferScheduleView({
                    type: tournamentData.type,
                    playoffPairs: updatedPairs,
                    maxPlayers,
                    championsLeaguePhase: 'knockout',
                    isChampionsLeague: true,
                    isChampionsLeagueTwoGroup: usingSecondGroup
                })
            );
            setActiveBracketStage(0);
            alert('Knockout stage started!');
        } catch (error) {
            console.error('Error starting Champions League knockout:', error);
            alert('Error starting knockout: ' + error.message);
        }
    };

    const handleOpenReportGame = (pair, stageIdx, pairIdx) => {
        if (pair.isBye || pair.team2 === 'BYE') {
            return;
        }
        if (pair.team1 === 'TBD' || pair.team2 === 'TBD' || !pair.team1 || !pair.team2) {
            alert('Cannot report game until both players are assigned.');
            return;
        }
        if (pair.gameStatus === 'Processed' && !authCtx.isAdmin) {
            alert('This game is already processed. Only admin can re-report it.');
            return;
        }
        if (!canReportGameForPair(pair)) {
            alert('Only match players or admin can report this game.');
            return;
        }

        if (isChampionsLeague && championsLeaguePhase === 'knockout' && !pair.group && pair.type === 'bo-2') {
            const { pair: repairedPair } = repairChampionsLeagueKnockoutPair(pair);
            const updatedPairs = playoffPairs.map((stage, currentStageIdx) =>
                currentStageIdx === stageIdx
                    ? stage.map((stagePair, currentPairIdx) => (currentPairIdx === pairIdx ? repairedPair : stagePair))
                    : stage
            );
            setPlayoffPairs(updatedPairs);
            authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs/${stageIdx}/${pairIdx}.json`,
                {
                    method: 'PUT',
                    body: JSON.stringify(repairedPair),
                    headers: { 'Content-Type': 'application/json' }
                }
            ).catch((error) => console.error('Failed to repair Champions League knockout BO-2 pair:', error));
        }

        const pairId = `${tournamentId}_s${stageIdx}_p${pairIdx}`;
        setSelectedPairId(pairId);
        // If the game is not PartiallyProcessed, wipe any stale progress record so
        // a fresh submission never inherits skip flags from a previous abandoned run
        if (pair.gameStatus !== 'PartiallyProcessed') {
            savePairProgress(tournamentId, pairId, null);
        }
        setSelectedInitialGameId(getReportModalAnchorGameIndex(pair));
        setSelectedStageIndex(stageIdx);
        setSelectedPairIndex(pairIdx);
        setShowReportGameModal(true);
    };

    const handleSaveMatchSchedule = async (stageIdx, pairIdx, scheduledAt) => {
        const pair = playoffPairs[stageIdx]?.[pairIdx];
        if (!pair) {
            return;
        }
        if (!canSchedulePairForPair(pair)) {
            alert('Only match players can set the start time.');
            return;
        }

        const base = `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs/${stageIdx}/${pairIdx}`;
        const scheduledBy = scheduledAt ? authCtx.userNickName : null;

        try {
            if (scheduledAt) {
                const atRes = await authFetch(`${base}/scheduledAt.json`, {
                    method: 'PUT',
                    body: JSON.stringify(scheduledAt)
                });
                const byRes = await authFetch(`${base}/scheduledBy.json`, {
                    method: 'PUT',
                    body: JSON.stringify(scheduledBy)
                });
                if (!atRes.ok || !byRes.ok) {
                    throw new Error('Failed to save schedule');
                }
            } else {
                await authFetch(`${base}/scheduledAt.json`, { method: 'DELETE' });
                await authFetch(`${base}/scheduledBy.json`, { method: 'DELETE' });
            }

            setPlayoffPairs((prev) => {
                const next = prev.map((stage) => [...stage]);
                next[stageIdx] = next[stageIdx].map((item, index) =>
                    index === pairIdx
                        ? { ...item, scheduledAt: scheduledAt || null, scheduledBy: scheduledBy || null }
                        : item
                );
                return next;
            });
        } catch (error) {
            console.error('Error saving match schedule:', error);
            throw error;
        }
    };

    // Helper function to update player ratings and statistics after a game
    const updatePlayerRatings = async (
        team1,
        team2,
        winnerId,
        { skipRatings = false, skipPlayerStats = false, seriesGames = null, onCheckpoint = null } = {}
    ) => {
        try {
            // Get player IDs
            const opponent1Id = await lookForUserId(team1);
            const opponent2Id = await lookForUserId(team2);

            const confirmPlayerIds = confirmWindow(
                `Player IDs fetched:\n${team1}: ${opponent1Id}\n${team2}: ${opponent2Id}\n\nContinue?`
            );
            if (!confirmPlayerIds) {
                return { success: false, newRatings: {} };
            }

            // Fetch current player data
            const opponent1PrevData = await lookForUserPrevScore(opponent1Id);
            const opponent2PrevData = await lookForUserPrevScore(opponent2Id);

            const opponent1Stats = opponent1PrevData.games?.heroes3 || { total: 0, win: 0, lose: 0 };
            console.log('opponent1Stats', opponent1Stats);
            const opponent2Stats = opponent2PrevData.games?.heroes3 || { total: 0, win: 0, lose: 0 };

            //TODO: Fix database structure - 'win' field may be missing in all records
            // Calculate win from total - lose if win field is missing
            const opponent1Win =
                opponent1Stats.win !== undefined
                    ? opponent1Stats.win
                    : (opponent1Stats.total || 0) - (opponent1Stats.lose || 0);
            const opponent2Win =
                opponent2Stats.win !== undefined
                    ? opponent2Stats.win
                    : (opponent2Stats.total || 0) - (opponent2Stats.lose || 0);

            // Extract most recent ratings
            const opponent1Rating = opponent1PrevData.ratings?.split(',').pop().trim() || '0';
            console.log('opponent1Rating', opponent1Rating);
            const opponent2Rating = opponent2PrevData.ratings?.split(',').pop().trim() || '0';

            const confirmCurrentStats = confirmWindow(
                `Current Stats:\n\n${team1}:\nRating: ${opponent1Rating}\nTotal: ${opponent1Stats.total}, Win: ${opponent1Win}, Lose: ${opponent1Stats.lose}\n\n${team2}:\nRating: ${opponent2Rating}\nTotal: ${opponent2Stats.total}, Win: ${opponent2Win}, Lose: ${opponent2Stats.lose}\n\nContinue?`
            );
            if (!confirmCurrentStats) {
                return { success: false, newRatings: {} };
            }

            // Determine winners
            const didWinOpponent1 = winnerId === opponent1Id;
            const didWinOpponent2 = winnerId === opponent2Id;

            const winnerName = didWinOpponent1 ? team1 : team2;
            const loserName = didWinOpponent1 ? team2 : team1;

            const confirmWinner = confirmWindow(`Winner determined: ${winnerName}\nLoser: ${loserName}\n\nContinue?`);
            if (!confirmWinner) {
                return { success: false, newRatings: {} };
            }

            // Update player game statistics (win/lose/total) - calculate before rating updates
            // Use calculated opponent1Win/opponent2Win instead of opponent1Stats.win to handle missing 'win' field
            const updatedOpponent1Stats = {
                total: (opponent1Stats.total || 0) + 1,
                win: opponent1Win + (didWinOpponent1 ? 1 : 0),
                lose: (opponent1Stats.lose || 0) + (didWinOpponent1 ? 0 : 1)
            };

            const updatedOpponent2Stats = {
                total: (opponent2Stats.total || 0) + 1,
                win: opponent2Win + (didWinOpponent2 ? 1 : 0),
                lose: (opponent2Stats.lose || 0) + (didWinOpponent2 ? 0 : 1)
            };

            // Extract latest ratings
            const opponent1CurrentRating = parseFloat(opponent1PrevData.ratings.split(',').pop().trim());
            const opponent2CurrentRating = parseFloat(opponent2PrevData.ratings.split(',').pop().trim());

            // Calculate new ratings — chain ELO across each played game in the series
            const { r1: opponent1NewRating, r2: opponent2NewRating } = calcSeriesRatings(
                opponent1CurrentRating,
                opponent2CurrentRating,
                team1,
                team2,
                seriesGames,
                didWinOpponent1
            );
            const playedGames = Array.isArray(seriesGames)
                ? seriesGames.filter((g) => g.gameWinner && g.gameWinner !== '')
                : [];
            const playedGamesCount = playedGames.length;
            console.log(`ELO chained across ${playedGamesCount || 1} game(s)`);

            // Build ELO context explanation for the confirmation dialog
            const buildEloExplanation = (playerName, currentRating, opponentRating, newRating) => {
                const change = newRating - currentRating;
                const changeStr = (change >= 0 ? '+' : '') + change.toFixed(2);
                let explanation = `${playerName}:\nOld: ${currentRating.toFixed(2)}  →  New: ${newRating.toFixed(2)}  (${changeStr})`;

                if (playedGamesCount > 1) {
                    const playerWins = playedGames.filter((g) => g.gameWinner === playerName).length;
                    const playerLosses = playedGamesCount - playerWins;
                    const wonSeries = playerWins > playerLosses;
                    const expectedPerGame = 1 / (1 + Math.pow(10, (opponentRating - currentRating) / 10));
                    const actualPerGame = playerWins / playedGamesCount;
                    explanation += `\n  Series: ${playerWins}-${playerLosses} (${playedGamesCount} games)`;
                    explanation += `\n  Expected win rate: ${(expectedPerGame * 100).toFixed(0)}%  |  Actual: ${(actualPerGame * 100).toFixed(0)}%`;
                    if (change < 0 && wonSeries) {
                        explanation += `\n  ↓ Won the series but underperformed expectations — rating reflects actual play level.`;
                    } else if (change < 0) {
                        explanation += `\n  ↓ Lost the series — rating dropped.`;
                    } else {
                        explanation += `\n  ↑ Outperformed or met expectations.`;
                    }
                }
                return explanation;
            };

            const confirmRatingChanges = confirmWindow(
                `Rating Changes:\n\n` +
                    buildEloExplanation(team1, opponent1CurrentRating, opponent2CurrentRating, opponent1NewRating) +
                    `\n\n` +
                    buildEloExplanation(team2, opponent2CurrentRating, opponent1CurrentRating, opponent2NewRating) +
                    `\n\nUpdate ratings?`
            );
            if (!confirmRatingChanges) {
                console.log('Rating changes preview cancelled - skipping ratings update but continuing to statistics');
            }

            // Confirm before updating ratings (only if preview was confirmed)
            if (confirmRatingChanges) {
                const confirmRatingsUpdate = confirmWindow(
                    `Update player ratings to database?\n\n${team1}: ${opponent1CurrentRating.toFixed(2)} → ${opponent1NewRating.toFixed(2)}\n${team2}: ${opponent2CurrentRating.toFixed(2)} → ${opponent2NewRating.toFixed(2)}\n\nUpdate ratings?`
                );
                if (confirmRatingsUpdate) {
                    if (!skipRatings) {
                        try {
                            console.log(
                                `Updating ${team1} (${opponent1Id}) rating: ${opponent1CurrentRating.toFixed(2)} → ${opponent1NewRating.toFixed(2)}`
                            );
                            await addScoreToUser(
                                opponent1Id,
                                opponent1PrevData,
                                opponent1NewRating,
                                winnerId,
                                tournamentId,
                                team1
                            );
                            console.log(`✓ ${team1} rating updated successfully`);

                            console.log(
                                `Updating ${team2} (${opponent2Id}) rating: ${opponent2CurrentRating.toFixed(2)} → ${opponent2NewRating.toFixed(2)}`
                            );
                            await addScoreToUser(
                                opponent2Id,
                                opponent2PrevData,
                                opponent2NewRating,
                                winnerId,
                                tournamentId,
                                team2
                            );
                            console.log(`✓ ${team2} rating updated successfully`);
                        } catch (error) {
                            console.error('Error updating player ratings:', error);
                            alert(`Error updating ratings: ${error.message}`);
                        }
                    } else {
                        console.log('Ratings update skipped (already done in previous session)');
                    }
                    if (onCheckpoint) {
                        await onCheckpoint('ratings');
                    }
                } else {
                    console.log('Player ratings update skipped by user');
                }
            }

            // Separate step for player statistics
            if (skipPlayerStats) {
                console.log('Player statistics update skipped (already done in previous session)');
                return {
                    success: true,
                    newRatings: {
                        [team1]: opponent1NewRating.toFixed(2),
                        [team2]: opponent2NewRating.toFixed(2)
                    }
                };
            }
            const confirmStatistics = confirmWindow(
                `Update Player Statistics?\n\n${team1}:\nOld - Total: ${opponent1Stats.total}, Win: ${opponent1Win}, Lose: ${opponent1Stats.lose}\nNew - Total: ${updatedOpponent1Stats.total}, Win: ${updatedOpponent1Stats.win}, Lose: ${updatedOpponent1Stats.lose}\n\n${team2}:\nOld - Total: ${opponent2Stats.total}, Win: ${opponent2Win}, Lose: ${opponent2Stats.lose}\nNew - Total: ${updatedOpponent2Stats.total}, Win: ${updatedOpponent2Stats.win}, Lose: ${updatedOpponent2Stats.lose}\n\nUpdate?`
            );
            if (!confirmStatistics) {
                console.log('Player statistics update skipped by user');
                alert('⚠️ Player statistics update skipped - continuing with next steps');
                return {
                    success: true,
                    newRatings: {
                        [team1]: opponent1NewRating.toFixed(2),
                        [team2]: opponent2NewRating.toFixed(2)
                    }
                };
            }

            // Update opponent 1 statistics
            const confirmStats1 = confirmWindow(
                `Update ${team1} statistics to database?\n\nTotal: ${updatedOpponent1Stats.total}, Win: ${updatedOpponent1Stats.win}, Lose: ${updatedOpponent1Stats.lose}\n\nUpdate?`
            );
            if (confirmStats1) {
                await authFetch(`${FIREBASE_DATABASE_URL}/users/${opponent1Id}/gamesPlayed/heroes3.json`, {
                    method: 'PUT',
                    body: JSON.stringify(updatedOpponent1Stats),
                    headers: { 'Content-Type': 'application/json' }
                });
                console.log(`${team1} statistics updated successfully`);
            } else {
                console.log(`${team1} statistics update skipped by user`);
            }

            // Update opponent 2 statistics
            const confirmStats2 = confirmWindow(
                `Update ${team2} statistics to database?\n\nTotal: ${updatedOpponent2Stats.total}, Win: ${updatedOpponent2Stats.win}, Lose: ${updatedOpponent2Stats.lose}\n\nUpdate?`
            );
            if (confirmStats2) {
                await authFetch(`${FIREBASE_DATABASE_URL}/users/${opponent2Id}/gamesPlayed/heroes3.json`, {
                    method: 'PUT',
                    body: JSON.stringify(updatedOpponent2Stats),
                    headers: { 'Content-Type': 'application/json' }
                });
                console.log(`${team2} statistics updated successfully`);
            } else {
                console.log(`${team2} statistics update skipped by user`);
            }

            console.log('Player ratings and statistics process completed');
            if (onCheckpoint) {
                await onCheckpoint('player_stats');
            }
            alert('✅ Player ratings and statistics process completed!');
            return {
                success: true,
                newRatings: {
                    [team1]: opponent1NewRating.toFixed(2),
                    [team2]: opponent2NewRating.toFixed(2)
                }
            };
        } catch (error) {
            console.error('Error updating player ratings and statistics:', error);
            throw error;
        }
    };

    const handleSubmitGameReport = async (reportData) => {
        // Ordered processing stages — used for skip logic on session restore
        const STAGES = [
            'castle_stats',
            'ratings',
            'player_stats',
            'game_posted',
            'prizes',
            'promotion',
            'tournament_status',
            'bracket'
        ];
        const stageAtLeast = (latest, target) => STAGES.indexOf(latest) >= STAGES.indexOf(target);

        await setDetailedProgressStage('Started');
        try {
            // Update the specific pair in playoffPairs
            const updatedPairs = [...playoffPairs];
            let pair = updatedPairs[selectedStageIndex][selectedPairIndex];
            if (isChampionsLeague && championsLeaguePhase === 'knockout' && !pair.group && pair.type === 'bo-2') {
                const repaired = repairChampionsLeagueKnockoutPair(pair);
                updatedPairs[selectedStageIndex][selectedPairIndex] = repaired.pair;
                pair = repaired.pair;
            }

            // Always check Firebase for saved progress — latestStage existence is the restore trigger,
            // not pair.gameStatus (which only reaches Firebase at the very end of the process)
            let skipCastleStats = false;
            let skipRatings = false;
            let skipPlayerStats = false;
            let skipGamePost = false;
            let skipPrizes = false;
            let skipPromotion = false;
            let skipTournamentStatus = false;
            let skipBracket = false;
            const savedProgress = await getPairProgress(tournamentId, selectedPairId);
            const latestStage = savedProgress?.latestStage || '';
            // Per-castle checkpoint keys stored as { g0_c1: true, g0_c2: true, g1_c1: true, ... }
            const completedCastleKeys = new Set(Object.keys(savedProgress || {}).filter((k) => /^g\d+_c[12]$/.test(k)));
            if (latestStage && latestStage !== 'submitted') {
                // 'submitted' means form was saved but processing hadn't started yet — no stages to skip
                skipCastleStats = stageAtLeast(latestStage, 'castle_stats');
                skipRatings = stageAtLeast(latestStage, 'ratings');
                skipPlayerStats = stageAtLeast(latestStage, 'player_stats');
                skipGamePost = stageAtLeast(latestStage, 'game_posted');
                skipPrizes = stageAtLeast(latestStage, 'prizes');
                skipPromotion = stageAtLeast(latestStage, 'promotion');
                skipTournamentStatus = stageAtLeast(latestStage, 'tournament_status');
                skipBracket = stageAtLeast(latestStage, 'bracket');
            }

            if (reportData.mockMode) {
                skipCastleStats = true;
                skipRatings = true;
                skipPlayerStats = true;
                skipGamePost = true;
                skipPrizes = true;
                skipTournamentStatus = true;
                skipPromotion = false;
                skipBracket = false;
            }

            // Build upfront summary of all DB operations and ask for one confirmation
            // Pre-fetch castle data here so we can show exact stats and reuse in the write loop
            const castleDataCache = new Map();
            // Pre-fetch player + prize data for summary (reused in updatePlayerRatings via cache)
            let summaryPlayerData = null; // { team1: { id, prevData, newRating, updatedStats }, team2: { ... } }
            let summaryPrizes = null;
            {
                const currentStage = pair.stage || getStageLabelForStorageIndex(selectedStageIndex, updatedPairs);
                const isResume = !!(latestStage && latestStage !== 'submitted');
                const hasWinner = !!reportData.winner && reportData.winner !== 'draw';
                const castleGames = reportData.games.filter(
                    (g) => g.castle1 && g.castle2 && g.gameWinner && g.gameStatus !== 'Processed'
                );

                // Pre-fetch current castle stats from DB
                if (!skipCastleStats && castleGames.length > 0) {
                    const uniqueCastles = [...new Set(castleGames.flatMap((g) => [g.castle1, g.castle2]))];
                    await Promise.all(
                        uniqueCastles.map(async (castle) => {
                            try {
                                const r = await authFetch(
                                    `${FIREBASE_DATABASE_URL}/statistic/heroes3/castles/${castle}.json`
                                );
                                if (r.ok) {
                                    castleDataCache.set(castle, await r.json());
                                }
                            } catch (e) {
                                console.warn(`Could not pre-fetch castle stats for ${castle}`, e);
                            }
                        })
                    );
                }

                // Pre-fetch player and prize data for ELO/stats/prize summary lines
                if (hasWinner && (!skipRatings || !skipPlayerStats || !skipPrizes)) {
                    try {
                        const [p1Id, p2Id] = await Promise.all([lookForUserId(pair.team1), lookForUserId(pair.team2)]);
                        const [p1Data, p2Data] = await Promise.all([
                            lookForUserPrevScore(p1Id),
                            lookForUserPrevScore(p2Id)
                        ]);

                        const winnerId = await lookForUserId(reportData.winner);
                        const didWin1 = winnerId === p1Id;
                        const didWin2 = winnerId === p2Id;

                        const p1CurrentRating = parseFloat(p1Data.ratings?.split(',').pop().trim() || '0');
                        const p2CurrentRating = parseFloat(p2Data.ratings?.split(',').pop().trim() || '0');
                        const { r1: p1NewRating, r2: p2NewRating } = calcSeriesRatings(
                            p1CurrentRating,
                            p2CurrentRating,
                            pair.team1,
                            pair.team2,
                            reportData.games,
                            didWin1
                        );

                        const p1Stats = p1Data.games?.heroes3 || { total: 0, win: 0, lose: 0 };
                        const p2Stats = p2Data.games?.heroes3 || { total: 0, win: 0, lose: 0 };
                        const p1Win =
                            p1Stats.win !== undefined ? p1Stats.win : (p1Stats.total || 0) - (p1Stats.lose || 0);
                        const p2Win =
                            p2Stats.win !== undefined ? p2Stats.win : (p2Stats.total || 0) - (p2Stats.lose || 0);

                        summaryPlayerData = {
                            team1: {
                                id: p1Id,
                                prevData: p1Data,
                                currentRating: p1CurrentRating,
                                newRating: p1NewRating,
                                currentStats: { total: p1Stats.total || 0, win: p1Win, lose: p1Stats.lose || 0 },
                                updatedStats: {
                                    total: (p1Stats.total || 0) + 1,
                                    win: p1Win + (didWin1 ? 1 : 0),
                                    lose: (p1Stats.lose || 0) + (didWin1 ? 0 : 1)
                                }
                            },
                            team2: {
                                id: p2Id,
                                prevData: p2Data,
                                currentRating: p2CurrentRating,
                                newRating: p2NewRating,
                                currentStats: { total: p2Stats.total || 0, win: p2Win, lose: p2Stats.lose || 0 },
                                updatedStats: {
                                    total: (p2Stats.total || 0) + 1,
                                    win: p2Win + (didWin2 ? 1 : 0),
                                    lose: (p2Stats.lose || 0) + (didWin2 ? 0 : 1)
                                }
                            },
                            winnerId
                        };

                        if (
                            !skipPrizes &&
                            (currentStage === 'Third Place' ||
                                currentStage === 'Final' ||
                                (hasLoserBracket && (currentStage === 'Grand Final' || currentStage === 'LB Final')))
                        ) {
                            summaryPrizes = await pullTournamentPrizes(tournamentId);
                        }
                    } catch (e) {
                        console.warn('Could not pre-fetch player data for summary', e);
                    }
                }

                const lines = [];

                if (isResume) {
                    lines.push(`⚡ RESUMING from checkpoint: "${latestStage}"`);
                    lines.push('');
                }

                lines.push('The following DB operations will run automatically:');
                lines.push('');

                if (reportData.mockMode) {
                    lines.push('  🧪 TEST MODE — tournament bracket only');
                    lines.push('  • Skipped: ELO, castle stats, player stats, game archive, prize payouts');
                    lines.push('  • Still runs: match result, promotion, bracket save');
                    lines.push('');
                }

                if (skipCastleStats) {
                    lines.push(
                        reportData.mockMode
                            ? '  • Castle stats: skipped (test mode)'
                            : '  ✓ Castle stats (already done)'
                    );
                } else if (castleGames.length > 0) {
                    castleGames.forEach((g, i) => {
                        const gameIndex = reportData.games.indexOf(g);
                        const alreadyC1 = completedCastleKeys.has(`g${gameIndex}_c1`);
                        const alreadyC2 = completedCastleKeys.has(`g${gameIndex}_c2`);
                        const isWinner1 = g.castleWinner === g.castle1;
                        const isWinner2 = g.castleWinner === g.castle2;
                        if (!alreadyC1) {
                            const d = castleDataCache.get(g.castle1) || { win: 0, lose: 0, total: 0 };
                            const label = isWinner1 ? 'W' : 'L';
                            lines.push(
                                `  • ${g.castle1} (game ${i + 1}) [${label}]: W${d.win || 0}→${(d.win || 0) + (isWinner1 ? 1 : 0)} L${d.lose || 0}→${(d.lose || 0) + (isWinner1 ? 0 : 1)} T${d.total || 0}→${(d.total || 0) + 1}`
                            );
                        }
                        if (!alreadyC2) {
                            const d = castleDataCache.get(g.castle2) || { win: 0, lose: 0, total: 0 };
                            const label = isWinner2 ? 'W' : 'L';
                            lines.push(
                                `  • ${g.castle2} (game ${i + 1}) [${label}]: W${d.win || 0}→${(d.win || 0) + (isWinner2 ? 1 : 0)} L${d.lose || 0}→${(d.lose || 0) + (isWinner2 ? 0 : 1)} T${d.total || 0}→${(d.total || 0) + 1}`
                            );
                        }
                    });
                } else {
                    lines.push('  • Castle stats: will update for games with castles + winner set');
                }

                if (!hasWinner) {
                    lines.push('');
                    if (reportData.winner === 'draw') {
                        lines.push('  • Draw (1-1) — ELO ratings and player stats will NOT be updated.');
                        if (!skipGamePost) {
                            lines.push('  • Post game record to /games/heroes3/ (with winner: draw)');
                        }
                    } else {
                        lines.push(
                            'No series winner selected — ratings, game post, prizes and bracket update will be skipped.'
                        );
                    }
                }

                if (hasWinner) {
                    if (!skipRatings) {
                        if (summaryPlayerData) {
                            const { team1, team2, winnerId } = summaryPlayerData;
                            const ch1 = (team1.newRating - team1.currentRating).toFixed(2);
                            const ch2 = (team2.newRating - team2.currentRating).toFixed(2);
                            lines.push(
                                `  • ELO: ${pair.team1} ${team1.currentRating.toFixed(2)}→${team1.newRating.toFixed(2)} (${ch1 > 0 ? '+' : ''}${ch1})`
                            );
                            lines.push(
                                `  • ELO: ${pair.team2} ${team2.currentRating.toFixed(2)}→${team2.newRating.toFixed(2)} (${ch2 > 0 ? '+' : ''}${ch2})`
                            );
                            const previewPlayedGames = reportData.games
                                ? reportData.games.filter((g) => g.gameWinner && g.gameWinner !== '')
                                : [];
                            if (previewPlayedGames.length > 1) {
                                const check = (playerName, data, isWinner, opponentCurrentRating) => {
                                    if (isWinner && data.newRating < data.currentRating) {
                                        const playerWins = previewPlayedGames.filter(
                                            (g) => g.gameWinner === playerName
                                        ).length;
                                        const ratingDiff = opponentCurrentRating - data.currentRating;
                                        const expectedPct = Math.round(100 / (1 + Math.pow(10, ratingDiff / 10)));
                                        const actualPct = Math.round((playerWins / previewPlayedGames.length) * 100);
                                        lines.push(
                                            `    ↓ ${playerName} won series (${playerWins}-${previewPlayedGames.length - playerWins}) but underperformed expectations (expected ${expectedPct}%, actual ${actualPct}%) — rating dropped.`
                                        );
                                    }
                                };
                                check(pair.team1, team1, winnerId === team1.id, team2.currentRating);
                                check(pair.team2, team2, winnerId === team2.id, team1.currentRating);
                            }
                        } else {
                            lines.push(`  • Update ELO ratings: ${pair.team1}, ${pair.team2}`);
                        }
                    } else {
                        lines.push(
                            reportData.mockMode ? '  • ELO ratings: skipped (test mode)' : '  ✓ Ratings (already done)'
                        );
                    }

                    if (!skipPlayerStats) {
                        if (summaryPlayerData) {
                            const { team1, team2 } = summaryPlayerData;
                            lines.push(
                                `  • Stats: ${pair.team1} W${team1.currentStats.win}→${team1.updatedStats.win} L${team1.currentStats.lose}→${team1.updatedStats.lose} T${team1.currentStats.total}→${team1.updatedStats.total}`
                            );
                            lines.push(
                                `  • Stats: ${pair.team2} W${team2.currentStats.win}→${team2.updatedStats.win} L${team2.currentStats.lose}→${team2.updatedStats.lose} T${team2.currentStats.total}→${team2.updatedStats.total}`
                            );
                        } else {
                            lines.push(`  • Update player stats (W/L/total): ${pair.team1}, ${pair.team2}`);
                        }
                    } else {
                        lines.push(
                            reportData.mockMode
                                ? '  • Player stats: skipped (test mode)'
                                : '  ✓ Player stats (already done)'
                        );
                    }

                    if (!skipGamePost) {
                        lines.push('  • Post game record to /games/heroes3/');
                    } else {
                        lines.push(
                            reportData.mockMode
                                ? '  • Game archive: skipped (test mode)'
                                : '  ✓ Game post (already done)'
                        );
                    }

                    if (!skipPrizes) {
                        if (currentStage === 'Third Place') {
                            if (summaryPrizes) {
                                const amt = summaryPrizes['3rd Place'];
                                lines.push(
                                    `  • Award 3rd place prize: ${reportData.winner} +${amt} (updates player prizes[] + totalPrize)`
                                );
                            } else {
                                lines.push(
                                    `  • Award 3rd place prize to winner (updates player prizes[] + totalPrize)`
                                );
                            }
                        } else if (hasLoserBracket && currentStage === 'LB Final') {
                            const lbFinalLoser = pair.team1 === reportData.winner ? pair.team2 : pair.team1;
                            if (summaryPrizes) {
                                lines.push(
                                    `  • Award 3rd place prize: ${lbFinalLoser} (LB Final loser) +${summaryPrizes['3rd Place']} (updates player prizes[] + totalPrize)`
                                );
                            } else {
                                lines.push(
                                    `  • Award 3rd place prize to LB Final loser (updates player prizes[] + totalPrize)`
                                );
                            }
                        } else if (currentStage === 'Final' || (hasLoserBracket && currentStage === 'Grand Final')) {
                            if (summaryPrizes) {
                                const loser = pair.team1 === reportData.winner ? pair.team2 : pair.team1;
                                lines.push(
                                    `  • Award 1st place prize: ${reportData.winner} +${summaryPrizes['1st Place']} (updates player prizes[] + totalPrize)`
                                );
                                lines.push(
                                    `  • Award 2nd place prize: ${loser} +${summaryPrizes['2nd Place']} (updates player prizes[] + totalPrize)`
                                );
                            } else {
                                lines.push(`  • Award 1st & 2nd place prizes (updates player prizes[] + totalPrize)`);
                            }
                        } else {
                            lines.push('  • Prizes: N/A for this stage');
                        }
                    } else {
                        lines.push(
                            reportData.mockMode ? '  • Prize payouts: skipped (test mode)' : '  ✓ Prizes (already done)'
                        );
                    }

                    if (!skipPromotion) {
                        const winner = reportData.winner;
                        const loser = pair.team1 === winner ? pair.team2 : pair.team1;
                        if (hasLoserBracket && currentStage === 'Semi-final') {
                            const slot = selectedPairIndex === 0 ? 'team1' : 'team2';
                            lines.push(`  • Promote: ${winner} → WB Final ${slot}`);
                            lines.push(`  • Drop: ${loser} → loser bracket`);
                        } else if (hasLoserBracket && currentStage === 'WB Final') {
                            lines.push(`  • Promote: ${winner} → Grand Final team1`);
                            lines.push(`  • Drop: ${loser} → LB Final team2`);
                        } else if (hasLoserBracket && currentStage === 'LB Final') {
                            lines.push(`  • Promote: ${winner} → Grand Final team2`);
                            lines.push(`  • ${loser} finishes 3rd place`);
                        } else if (hasLoserBracket && currentStage.startsWith('LB')) {
                            lines.push(`  • Promote: ${winner} → next loser bracket round`);
                            lines.push(`  • ${loser} is eliminated`);
                        } else if (hasLoserBracket && currentStage === 'Grand Final') {
                            lines.push(`  • No promotion (Grand Final is the last match)`);
                        } else if (currentStage === 'Semi-final') {
                            const finalIdx = getStorageIndexForStageLabel('Final', updatedPairs);
                            const thirdIdx = getStorageIndexForStageLabel('Third Place', updatedPairs);
                            const slot = selectedPairIndex === 0 ? 'team1' : 'team2';
                            if (finalIdx !== -1) {
                                lines.push(`  • Promote: ${winner} → Final ${slot}`);
                            }
                            if (thirdIdx !== -1) {
                                lines.push(`  • Promote: ${loser} → Third Place ${slot}`);
                            }
                            if (finalIdx === -1 && thirdIdx === -1) {
                                lines.push(`  • Promote: ${winner} → next stage`);
                            }
                        } else if (currentStage === 'Quarter-final') {
                            const semiIdx = getStorageIndexForStageLabel('Semi-final', updatedPairs);
                            const semiPairIdx = Math.floor(selectedPairIndex / 2);
                            const slot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                            lines.push(
                                `  • Promote: ${winner} → Semi-final ${semiPairIdx + 1} ${slot}${semiIdx === -1 ? ' (stage not found)' : ''}`
                            );
                        } else if (currentStage === '1/8 Final') {
                            const quarterIdx = getStorageIndexForStageLabel('Quarter-final', updatedPairs);
                            const quarterPairIdx = Math.floor(selectedPairIndex / 2);
                            const slot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                            lines.push(
                                `  • Promote: ${winner} → Quarter-final ${quarterPairIdx + 1} ${slot}${quarterIdx === -1 ? ' (stage not found)' : ''}`
                            );
                        } else if (currentStage === '1/16 Final') {
                            const eighthIdx = getStorageIndexForStageLabel('1/8 Final', updatedPairs);
                            const eighthPairIdx = Math.floor(selectedPairIndex / 2);
                            const slot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                            lines.push(
                                `  • Promote: ${winner} → 1/8 Final ${eighthPairIdx + 1} ${slot}${eighthIdx === -1 ? ' (stage not found)' : ''}`
                            );
                        } else if (currentStage === 'Final' || currentStage === 'Third Place') {
                            lines.push(`  • No promotion (${currentStage} is the final stage)`);
                        } else if (isLeague || isSwiss || isChampionsLeague) {
                            lines.push(
                                `  • Promotion: N/A (${isSwiss ? 'Swiss' : isChampionsLeague ? 'Champions League group' : 'league'} format)`
                            );
                        } else {
                            lines.push(`  • Promote: ${winner} → next stage`);
                        }

                        if (
                            hasLoserBracket &&
                            !currentStage.startsWith('LB') &&
                            !['Semi-final', 'WB Final', 'Grand Final'].includes(currentStage)
                        ) {
                            lines.push(`  • Drop: ${loser} → loser bracket`);
                        }
                    } else {
                        lines.push('  ✓ Promotion (already done)');
                    }

                    const finalStageForStatus =
                        currentStage === 'Final' || (hasLoserBracket && currentStage === 'Grand Final');
                    if (!skipTournamentStatus && finalStageForStatus) {
                        lines.push('  • Set tournament status → Finished + snapshot leaderboard + recalculate stars');
                    } else if (finalStageForStatus && (skipTournamentStatus || reportData.mockMode)) {
                        lines.push(
                            reportData.mockMode
                                ? '  • Tournament status / star recalc: skipped (test mode)'
                                : '  ✓ Tournament status (already done)'
                        );
                    }

                    if (!skipBracket) {
                        lines.push('  • Save bracket to DB (PUT /bracket/playoffPairs)');
                    } else {
                        lines.push('  ✓ Bracket update (already done)');
                    }
                }

                const confirmed = window.confirm(
                    reportData.mockMode
                        ? `🧪 TEST MODE — bracket + promotion only\n\n${lines.join('\n')}\n\nContinue?`
                        : lines.join('\n')
                );
                if (!confirmed) {
                    setDetailedProgressStage('Cancelled');
                    alert('Game report submission cancelled. No changes were made.');
                    return;
                }
            }

            if (pair.gameStatus === 'Processed' && !authCtx.isAdmin) {
                alert('This game is already processed. Only admin can re-report it.');
                return;
            }

            if (!canReportGameForPair(pair)) {
                alert('Only match players or admin can submit this game report.');
                return;
            }

            pair.score1 = reportData.score1;
            pair.score2 = reportData.score2;
            pair.winner = reportData.winner;
            pair.testReport = Boolean(reportData.mockMode);
            // Ensure all progress fields are nested under 'progress' in each game
            pair.games = reportData.games.map((g) => {
                const stored = moveProgressFieldsToNested(stripUiFields(g));
                if (reportData.mockMode) {
                    stored.testOnly = true;
                }
                return stored;
            });
            // Set game status based on whether winner is selected
            pair.gameStatus = reportData.winner ? 'Finished' : 'In Progress';

            setPlayoffPairs(updatedPairs);
            await setDetailedProgressStage('Pair state updated');

            // Update castle statistics for each game (runs regardless of overall winner)
            let anyCastleWritten = false; // tracks if any castle stat was actually saved to DB
            if (!skipCastleStats && !reportData.mockMode) {
                for (let gameIndex = 0; gameIndex < reportData.games.length; gameIndex++) {
                    const game = reportData.games[gameIndex];
                    const castleIdx = gameIndex + 1;
                    // Per-game flags for downstream stages
                    game._skipRatings = skipRatings;
                    game._skipGamePost = skipGamePost;
                    game._skipPrizes = skipPrizes;

                    // Skip games that have already been fully processed
                    if (game.gameStatus === 'Processed') {
                        setDetailedProgressStage(`Game ${castleIdx} already processed`);
                        console.log(`Game ${game.gameId + 1} already processed, skipping castle stats update`);
                        continue;
                    }

                    if (game.castle1 && game.castle2 && game.gameWinner) {
                        console.log('game', game);
                        const c1Key = `g${gameIndex}_c1`;
                        const c2Key = `g${gameIndex}_c2`;
                        let castle1Skipped = false;
                        let castle2Skipped = false;

                        // Update castle1 stats
                        if (!completedCastleKeys.has(c1Key)) {
                            setDetailedProgressStage(`First castle processed`, {
                                castle: game.castle1,
                                gameId: game.gameId
                            });
                            // Use pre-fetched data if available, otherwise fetch now
                            let castle1Data = castleDataCache.get(game.castle1);
                            if (!castle1Data) {
                                const castle1Response = await authFetch(
                                    `${FIREBASE_DATABASE_URL}/statistic/heroes3/castles/${game.castle1}.json`
                                );
                                if (castle1Response.ok) {
                                    castle1Data = await castle1Response.json();
                                }
                            }
                            if (castle1Data !== undefined) {
                                const isWinner = game.castleWinner === game.castle1;
                                const updatedCastle1Stats = {
                                    win: (castle1Data.win || 0) + (isWinner ? 1 : 0),
                                    lose: (castle1Data.lose || 0) + (isWinner ? 0 : 1),
                                    total: (castle1Data.total || 0) + 1
                                };
                                const confirmCastle1 = confirmWindow(
                                    `Update ${game.castle1} castle stats?\n\nOld - Win: ${castle1Data.win || 0}, Lose: ${castle1Data.lose || 0}, Total: ${castle1Data.total || 0}\nNew - Win: ${updatedCastle1Stats.win}, Lose: ${updatedCastle1Stats.lose}, Total: ${updatedCastle1Stats.total}\n\nUpdate?`
                                );
                                if (confirmCastle1) {
                                    await authFetch(
                                        `${FIREBASE_DATABASE_URL}/statistic/heroes3/castles/${game.castle1}.json`,
                                        {
                                            method: 'PUT',
                                            body: JSON.stringify(updatedCastle1Stats),
                                            headers: { 'Content-Type': 'application/json' }
                                        }
                                    );
                                    console.log(`${game.castle1} castle stats updated`);
                                    updateGameStatusForPartialProgress(game);
                                    await updatePairProgressCastle(tournamentId, selectedPairId, c1Key);
                                    anyCastleWritten = true;
                                } else {
                                    castle1Skipped = true;
                                    console.log(`${game.castle1} castle stats update skipped`);
                                }
                            }
                        } else {
                            console.log(`${game.castle1} (game ${castleIdx}) already checkpointed, skipping`);
                        }

                        // Update castle2 stats
                        if (!completedCastleKeys.has(c2Key)) {
                            setDetailedProgressStage(`Second castle processed`, {
                                castle: game.castle2,
                                gameId: game.gameId
                            });
                            // Use pre-fetched data if available, otherwise fetch now
                            let castle2Data = castleDataCache.get(game.castle2);
                            if (!castle2Data) {
                                const castle2Response = await authFetch(
                                    `${FIREBASE_DATABASE_URL}/statistic/heroes3/castles/${game.castle2}.json`
                                );
                                if (castle2Response.ok) {
                                    castle2Data = await castle2Response.json();
                                }
                            }
                            if (castle2Data !== undefined) {
                                const isWinner = game.castleWinner === game.castle2;
                                const updatedCastle2Stats = {
                                    win: (castle2Data.win || 0) + (isWinner ? 1 : 0),
                                    lose: (castle2Data.lose || 0) + (isWinner ? 0 : 1),
                                    total: (castle2Data.total || 0) + 1
                                };
                                const confirmCastle2 = confirmWindow(
                                    `Update ${game.castle2} castle stats?\n\nOld - Win: ${castle2Data.win || 0}, Lose: ${castle2Data.lose || 0}, Total: ${castle2Data.total || 0}\nNew - Win: ${updatedCastle2Stats.win}, Lose: ${updatedCastle2Stats.lose}, Total: ${updatedCastle2Stats.total}\n\nUpdate?`
                                );
                                if (confirmCastle2) {
                                    await authFetch(
                                        `${FIREBASE_DATABASE_URL}/statistic/heroes3/castles/${game.castle2}.json`,
                                        {
                                            method: 'PUT',
                                            body: JSON.stringify(updatedCastle2Stats),
                                            headers: { 'Content-Type': 'application/json' }
                                        }
                                    );
                                    console.log(`${game.castle2} castle stats updated`);
                                    updateGameStatusForPartialProgress(game);
                                    await updatePairProgressCastle(tournamentId, selectedPairId, c2Key);
                                    anyCastleWritten = true;
                                } else {
                                    castle2Skipped = true;
                                    console.log(`${game.castle2} castle stats update skipped`);
                                }
                            }
                        } else {
                            console.log(`${game.castle2} (game ${castleIdx}) already checkpointed, skipping`);
                        }

                        // If both castle updates were skipped, still mark as processed
                        if (castle1Skipped && castle2Skipped) {
                            game.gameStatus = 'Processed';
                            if (pair.games[gameIndex]) {
                                pair.games[gameIndex].gameStatus = 'Processed';
                            }
                            setDetailedProgressStage(`Game ${castleIdx} marked as Processed (skipped)`, {
                                gameId: game.gameId
                            });
                            console.log(`Game ${game.gameId + 1} marked as Processed (skipped)`);
                        } else if (!castle1Skipped || !castle2Skipped) {
                            // At least one castle was written — mark the individual game as Processed
                            game.gameStatus = 'Processed';
                            if (pair.games[gameIndex]) {
                                pair.games[gameIndex].gameStatus = 'Processed';
                            }
                        }
                    }
                }

                // Save castle_stats stage checkpoint only if at least one castle was actually written to DB
                if (anyCastleWritten) {
                    await updatePairProgressStage(tournamentId, selectedPairId, 'castle_stats');
                    pair.gameStatus = 'PartiallyProcessed';
                    setPlayoffPairs(updatedPairs);
                }
            } else {
                console.log('Castle stats step skipped (already done in previous session)');
            }

            // If overall winner is selected, handle ratings, game posting, and promotions
            if (reportData.winner) {
                const isDraw = reportData.winner === 'draw';
                // Update player ratings and stats (each writes its own checkpoint via onCheckpoint callback)
                let ratingResult = null;
                const skipDoublesElo = isDoublesTournament(matchRegulationsTournament);
                if (!isDraw && !skipDoublesElo && (!skipRatings || !skipPlayerStats)) {
                    const winnerId = await lookForUserId(reportData.winner);
                    ratingResult = await updatePlayerRatings(pair.team1, pair.team2, winnerId, {
                        skipRatings,
                        skipPlayerStats,
                        seriesGames: pair.games,
                        onCheckpoint: (stage) => updatePairProgressStage(tournamentId, selectedPairId, stage)
                    });
                    setDetailedProgressStage('Ratings and stats updated');
                } else {
                    console.log('Ratings and player_stats steps skipped (already done in previous session)');
                }

                // Use the newly calculated ratings directly
                let team1NewRating = null;
                let team2NewRating = null;
                if (ratingResult && ratingResult.newRatings) {
                    team1NewRating = ratingResult.newRatings[pair.team1];
                    team2NewRating = ratingResult.newRatings[pair.team2];

                    if (team1NewRating !== null && team1NewRating !== undefined) {
                        const currentRatings1 =
                            typeof pair.ratings1 === 'string'
                                ? pair.ratings1
                                : pair.ratings1 !== null && pair.ratings1 !== undefined
                                  ? String(pair.ratings1)
                                  : '';
                        pair.ratings1 = currentRatings1 ? `${currentRatings1}, ${team1NewRating}` : `${team1NewRating}`;
                    }
                    if (team2NewRating !== null && team2NewRating !== undefined) {
                        const currentRatings2 =
                            typeof pair.ratings2 === 'string'
                                ? pair.ratings2
                                : pair.ratings2 !== null && pair.ratings2 !== undefined
                                  ? String(pair.ratings2)
                                  : '';
                        pair.ratings2 = currentRatings2 ? `${currentRatings2}, ${team2NewRating}` : `${team2NewRating}`;
                    }
                }
                // Update state to reflect the new ratings for tooltip display
                setPlayoffPairs(updatedPairs);

                if (!skipGamePost) {
                    // Post game to database
                    const gameData = {
                        opponent1: pair.team1,
                        opponent2: pair.team2,
                        date: new Date().toISOString(),
                        games: reportData.games.map((g) => moveProgressFieldsToNested(stripUiFields(g))),
                        tournamentName: tournamentName,
                        tournamentId,
                        stage: pair.stage || getStageLabelForStorageIndex(selectedStageIndex, updatedPairs) || null,
                        stageIndex: selectedStageIndex,
                        pairIndex: selectedPairIndex,
                        gameType: pair.type,
                        opponent1Castle: reportData.games[0]?.castle1 || '',
                        opponent2Castle: reportData.games[0]?.castle2 || '',
                        score: `${reportData.score1}-${reportData.score2}`,
                        winner: reportData.winner,
                        streamUrl: pair.streamUrl || pair.streamLogin || null,
                        streamLogin: pair.streamLogin || null
                    };

                    console.log('Game data to be posted:', JSON.stringify(gameData, null, 2));
                    console.log(
                        'Games with gold and restarts:',
                        gameData.games.map((g) => ({
                            gameId: g.gameId,
                            gold1: g.gold1,
                            gold2: g.gold2,
                            restart1_111: g.restart1_111,
                            restart1_112: g.restart1_112,
                            restart2_111: g.restart2_111,
                            restart2_112: g.restart2_112
                        }))
                    );

                    const confirmGamePost = confirmWindow(
                        `Post game to database?\n\n${pair.team1} vs ${pair.team2}\nScore: ${reportData.score1}-${reportData.score2}\nWinner: ${reportData.winner}\n\nPost game?`
                    );
                    if (confirmGamePost) {
                        const matchKey = buildMatchKey(gameData, tournamentId);
                        gameData.matchKey = matchKey;

                        const existingGameResponse = await authFetch(
                            `${FIREBASE_DATABASE_URL}/games/heroes3/${matchKey}.json`
                        );
                        const existingGameData = await existingGameResponse.json();

                        if (existingGameData) {
                            console.log('Skipping duplicate game record:', gameData);
                        } else {
                            const fetchResponse = await authFetch(
                                `${FIREBASE_DATABASE_URL}/games/heroes3/${matchKey}.json`,
                                {
                                    method: 'PUT',
                                    body: JSON.stringify(gameData),
                                    headers: {
                                        'Content-Type': 'application/json'
                                    }
                                }
                            );

                            if (fetchResponse.ok) {
                                console.log('Game posted to database successfully');
                                console.log('Gold and restart data stored for all games');
                            } else {
                                console.error('Error posting game to database:', fetchResponse.statusText);
                            }
                        }
                    } else {
                        console.log('Game posting skipped by user');
                    }
                    await updatePairProgressStage(tournamentId, selectedPairId, 'game_posted');
                } else {
                    console.log('Game post step skipped (already done in previous session)');
                }

                if (!skipPromotion) {
                    setDetailedProgressStage('Promotion processing');
                    // Promote winner and loser to next stage
                    const currentStage = pair.stage || getStageLabelForStorageIndex(selectedStageIndex, updatedPairs);
                    const winner = reportData.winner;
                    const loser = pair.team1 === winner ? pair.team2 : pair.team1;

                    console.log(`Current stage: ${currentStage}, Winner: ${winner}, Loser: ${loser}`);

                    // Promote based on current stage
                    if (hasLoserBracket && currentStage === 'Semi-final') {
                        // Double elimination: Semi-final winners meet in WB Final.
                        // The loser is dropped into the loser bracket further below (dropLoserToBracket).
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;
                        const wbFinalStageIndex = getStorageIndexForStageLabel('WB Final', updatedPairs);
                        if (wbFinalStageIndex !== -1 && updatedPairs[wbFinalStageIndex]?.[0]) {
                            const wbFinalPair = updatedPairs[wbFinalStageIndex][0];
                            const teamSlot = selectedPairIndex === 0 ? 'team1' : 'team2';
                            const ratingsSlot = selectedPairIndex === 0 ? 'ratings1' : 'ratings2';
                            const starsSlot = selectedPairIndex === 0 ? 'stars1' : 'stars2';

                            const confirmPromoteToWbFinal = confirmWindow(
                                `Promote winner to WB Final?\n\n${winner} → WB Final ${teamSlot}\n\nPromote?`
                            );

                            if (confirmPromoteToWbFinal) {
                                if (wbFinalPair[teamSlot] === 'TBD' || !wbFinalPair[teamSlot]) {
                                    wbFinalPair[teamSlot] = winner;
                                    wbFinalPair[ratingsSlot] =
                                        winnerRating || (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                    wbFinalPair[starsSlot] = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                    console.log(
                                        `Promoted ${winner} to WB Final ${teamSlot} with updated rating: ${wbFinalPair[ratingsSlot]}`
                                    );
                                }
                            } else {
                                console.log(`Promotion to WB Final cancelled by user`);
                            }
                        }
                    } else if (hasLoserBracket && currentStage === 'WB Final') {
                        // Double elimination: WB Final winner takes team1 of the Grand Final.
                        // The loser is dropped into LB Final further below (dropLoserToBracket).
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;
                        const grandFinalStageIndex = getStorageIndexForStageLabel('Grand Final', updatedPairs);
                        if (grandFinalStageIndex !== -1 && updatedPairs[grandFinalStageIndex]?.[0]) {
                            const grandFinalPair = updatedPairs[grandFinalStageIndex][0];

                            const confirmPromoteToGrandFinal = confirmWindow(
                                `Promote winner to Grand Final?\n\n${winner} → Grand Final team1\n\nPromote?`
                            );

                            if (confirmPromoteToGrandFinal) {
                                if (grandFinalPair.team1 === 'TBD' || !grandFinalPair.team1) {
                                    grandFinalPair.team1 = winner;
                                    grandFinalPair.ratings1 =
                                        winnerRating || (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                    grandFinalPair.stars1 = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                    console.log(
                                        `Promoted ${winner} to Grand Final team1 with updated rating: ${grandFinalPair.ratings1}`
                                    );
                                }
                            } else {
                                console.log(`Promotion to Grand Final cancelled by user`);
                            }
                        }
                    } else if (currentStage === 'Semi-final') {
                        // Winner goes to Final, Loser goes to Third Place
                        const finalStageIndex = getStorageIndexForStageLabel('Final', updatedPairs);
                        const thirdPlaceStageIndex = getStorageIndexForStageLabel('Third Place', updatedPairs);

                        // Use the newly calculated ratings
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;
                        const loserRating = winner === pair.team1 ? team2NewRating : team1NewRating;

                        // Promote winner to Final
                        if (
                            finalStageIndex !== -1 &&
                            updatedPairs[finalStageIndex] &&
                            updatedPairs[finalStageIndex][0]
                        ) {
                            const finalPair = updatedPairs[finalStageIndex][0];
                            const teamSlot = selectedPairIndex === 0 ? 'team1' : 'team2';

                            const confirmPromoteToFinal = confirmWindow(
                                `Promote winner to Final?\n\n${winner} → Final ${teamSlot}\n\nPromote?`
                            );

                            if (confirmPromoteToFinal) {
                                // Determine which slot to fill based on which semi-final this is
                                if (selectedPairIndex === 0) {
                                    // First semi-final winner goes to team1 of Final
                                    if (finalPair.team1 === 'TBD' || !finalPair.team1) {
                                        finalPair.team1 = winner;
                                        finalPair.ratings1 =
                                            winnerRating ||
                                            (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                        finalPair.stars1 = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                        console.log(
                                            `Promoted ${winner} to Final team1 with updated rating: ${finalPair.ratings1}`
                                        );
                                    }
                                } else if (selectedPairIndex === 1) {
                                    // Second semi-final winner goes to team2 of Final
                                    if (finalPair.team2 === 'TBD' || !finalPair.team2) {
                                        finalPair.team2 = winner;
                                        finalPair.ratings2 =
                                            winnerRating ||
                                            (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                        finalPair.stars2 = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                        console.log(
                                            `Promoted ${winner} to Final team2 with updated rating: ${finalPair.ratings2}`
                                        );
                                    }
                                }
                            } else {
                                console.log(`Promotion to Final cancelled by user`);
                            }
                        }

                        // Promote loser to Third Place
                        if (
                            thirdPlaceStageIndex !== -1 &&
                            updatedPairs[thirdPlaceStageIndex] &&
                            updatedPairs[thirdPlaceStageIndex][0]
                        ) {
                            const thirdPlacePair = updatedPairs[thirdPlaceStageIndex][0];
                            const teamSlot = selectedPairIndex === 0 ? 'team1' : 'team2';

                            const confirmPromoteToThirdPlace = confirmWindow(
                                `Promote loser to Third Place?\n\n${loser} → Third Place ${teamSlot}\n\nPromote?`
                            );

                            if (confirmPromoteToThirdPlace) {
                                // Determine which slot to fill based on which semi-final this is
                                if (selectedPairIndex === 0) {
                                    // First semi-final loser goes to team1 of Third Place
                                    if (thirdPlacePair.team1 === 'TBD' || !thirdPlacePair.team1) {
                                        thirdPlacePair.team1 = loser;
                                        thirdPlacePair.ratings1 =
                                            loserRating || (pair.winner === pair.team1 ? pair.ratings2 : pair.ratings1);
                                        thirdPlacePair.stars1 = pair.winner === pair.team1 ? pair.stars2 : pair.stars1;
                                        console.log(
                                            `Promoted ${loser} to Third Place team1 with updated rating: ${thirdPlacePair.ratings1}`
                                        );
                                    }
                                } else if (selectedPairIndex === 1) {
                                    // Second semi-final loser goes to team2 of Third Place
                                    if (thirdPlacePair.team2 === 'TBD' || !thirdPlacePair.team2) {
                                        thirdPlacePair.team2 = loser;
                                        thirdPlacePair.ratings2 =
                                            loserRating || (pair.winner === pair.team1 ? pair.ratings2 : pair.ratings1);
                                        thirdPlacePair.stars2 = pair.winner === pair.team1 ? pair.stars2 : pair.stars1;
                                        console.log(
                                            `Promoted ${loser} to Third Place team2 with updated rating: ${thirdPlacePair.ratings2}`
                                        );
                                    }
                                }
                            } else {
                                console.log(`Promotion to Third Place cancelled by user`);
                            }
                        }
                    } else if (currentStage === 'Quarter-final') {
                        // Winner goes to Semi-final
                        // Use the newly calculated rating for the winner
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;

                        const semiStageIndex = getStorageIndexForStageLabel('Semi-final', updatedPairs);
                        if (semiStageIndex !== -1 && updatedPairs[semiStageIndex]) {
                            const semiPairIndex = Math.floor(selectedPairIndex / 2);
                            const semiPair = updatedPairs[semiStageIndex][semiPairIndex];
                            if (semiPair) {
                                const teamSlot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                                const ratingsSlot = teamSlot === 'team1' ? 'ratings1' : 'ratings2';
                                const starsSlot = teamSlot === 'team1' ? 'stars1' : 'stars2';

                                const confirmPromoteToSemi = confirmWindow(
                                    `Promote winner to Semi-final?\n\n${winner} → Semi-final ${semiPairIndex + 1} ${teamSlot}\n\nPromote?`
                                );

                                if (confirmPromoteToSemi) {
                                    if (semiPair[teamSlot] === 'TBD' || !semiPair[teamSlot]) {
                                        semiPair[teamSlot] = winner;
                                        semiPair[ratingsSlot] =
                                            winnerRating ||
                                            (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                        semiPair[starsSlot] = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                        console.log(
                                            `Promoted ${winner} to Semi-final ${semiPairIndex} ${teamSlot} with updated rating: ${semiPair[ratingsSlot]}`
                                        );
                                    }
                                } else {
                                    console.log(`Promotion to Semi-final cancelled by user`);
                                }
                            }
                        }
                    } else if (currentStage === '1/8 Final') {
                        // Winner goes to Quarter-final
                        // Use the newly calculated rating for the winner
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;

                        const quarterStageIndex = getStorageIndexForStageLabel('Quarter-final', updatedPairs);
                        if (quarterStageIndex !== -1 && updatedPairs[quarterStageIndex]) {
                            const quarterPairIndex = Math.floor(selectedPairIndex / 2);
                            const quarterPair = updatedPairs[quarterStageIndex][quarterPairIndex];
                            if (quarterPair) {
                                const teamSlot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                                const ratingsSlot = selectedPairIndex % 2 === 0 ? 'ratings1' : 'ratings2';
                                const starsSlot = selectedPairIndex % 2 === 0 ? 'stars1' : 'stars2';

                                const confirmPromoteToQuarter = confirmWindow(
                                    `Promote winner to Quarter-final?\n\n${winner} → Quarter-final ${quarterPairIndex + 1} ${teamSlot}\n\nPromote?`
                                );

                                if (confirmPromoteToQuarter) {
                                    if (quarterPair[teamSlot] === 'TBD' || !quarterPair[teamSlot]) {
                                        quarterPair[teamSlot] = winner;
                                        quarterPair[ratingsSlot] =
                                            winnerRating ||
                                            (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                        quarterPair[starsSlot] = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                        console.log(
                                            `Promoted ${winner} to Quarter-final ${quarterPairIndex} ${teamSlot} with updated rating: ${quarterPair[ratingsSlot]}`
                                        );
                                    }
                                } else {
                                    console.log(`Promotion to Quarter-final cancelled by user`);
                                }
                            }
                        }
                    } else if (currentStage === '1/16 Final') {
                        // Winner goes to 1/8 Final
                        // Use the newly calculated rating for the winner
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;

                        const eighthStageIndex = getStorageIndexForStageLabel('1/8 Final', updatedPairs);
                        if (eighthStageIndex !== -1 && updatedPairs[eighthStageIndex]) {
                            const eighthPairIndex = Math.floor(selectedPairIndex / 2);
                            const eighthPair = updatedPairs[eighthStageIndex][eighthPairIndex];
                            if (eighthPair) {
                                const teamSlot = selectedPairIndex % 2 === 0 ? 'team1' : 'team2';
                                const ratingsSlot = selectedPairIndex % 2 === 0 ? 'ratings1' : 'ratings2';
                                const starsSlot = selectedPairIndex % 2 === 0 ? 'stars1' : 'stars2';

                                const confirmPromoteToEighth = confirmWindow(
                                    `Promote winner to 1/8 Final?\n\n${winner} → 1/8 Final ${eighthPairIndex + 1} ${teamSlot}\n\nPromote?`
                                );

                                if (confirmPromoteToEighth) {
                                    if (eighthPair[teamSlot] === 'TBD' || !eighthPair[teamSlot]) {
                                        eighthPair[teamSlot] = winner;
                                        eighthPair[ratingsSlot] =
                                            winnerRating ||
                                            (pair.winner === pair.team1 ? pair.ratings1 : pair.ratings2);
                                        eighthPair[starsSlot] = pair.winner === pair.team1 ? pair.stars1 : pair.stars2;
                                        console.log(
                                            `Promoted ${winner} to 1/8 Final ${eighthPairIndex} ${teamSlot} with updated rating: ${eighthPair[ratingsSlot]}`
                                        );
                                    }
                                } else {
                                    console.log(`Promotion to 1/8 Final cancelled by user`);
                                }
                            }
                        }
                    }

                    if (hasLoserBracket && reportData.winner) {
                        const loserRating = winner === pair.team1 ? team2NewRating : team1NewRating;
                        const loserStars = winner === pair.team1 ? pair.stars2 : pair.stars1;
                        const winnerRating = winner === pair.team1 ? team1NewRating : team2NewRating;
                        const winnerStars = winner === pair.team1 ? pair.stars1 : pair.stars2;

                        if (
                            !currentStage.startsWith('LB') &&
                            currentStage !== 'Grand Final' &&
                            loser &&
                            loser !== 'TBD'
                        ) {
                            dropLoserToBracket({
                                updatedPairs,
                                stageLabels,
                                currentStage,
                                pairIndex: selectedPairIndex,
                                loser,
                                loserRating,
                                loserStars,
                                maxPlayers
                            });
                        }

                        if (currentStage.startsWith('LB') || currentStage === 'LB Final') {
                            promoteLoserBracketWinner({
                                updatedPairs,
                                stageLabels,
                                currentStage,
                                pairIndex: selectedPairIndex,
                                winner,
                                winnerRating,
                                winnerStars,
                                maxPlayers
                            });
                        }
                    }

                    // Update the local state with promoted players
                    setPlayoffPairs(updatedPairs);
                    setDetailedProgressStage('Finished');
                    await updatePairProgressStage(tournamentId, selectedPairId, 'promotion');
                }

                // Placement names must not depend on prize payout / user-id lookup succeeding.
                // Double-elim 3rd = LB Final loser; single-elim 3rd = Third Place winner.
                if (!reportData.mockMode && reportData.winner && reportData.winner !== 'draw') {
                    const placementStage = pair.stage || getStageLabelForStorageIndex(selectedStageIndex, updatedPairs);
                    const placementThird = resolveThirdPlaceFinisher({
                        hasLoserBracket,
                        stage: placementStage,
                        winner: reportData.winner,
                        team1: pair.team1,
                        team2: pair.team2
                    });
                    if (placementThird) {
                        try {
                            await ensureThirdPlaceWinnerRecorded(placementThird);
                        } catch (error) {
                            console.error('Failed to record 3rd place winner:', error);
                        }
                    }

                    if (placementStage === 'Final' || (hasLoserBracket && placementStage === 'Grand Final')) {
                        const backfilledThird = resolveThirdPlaceFromPlayoffPairs(updatedPairs, {
                            hasLoserBracket
                        });
                        if (backfilledThird) {
                            try {
                                await ensureThirdPlaceWinnerRecorded(backfilledThird);
                            } catch (error) {
                                console.error('Failed to backfill 3rd place winner:', error);
                            }
                        }
                    }
                }

                if (!skipPrizes) {
                    const currentStage = pair.stage || getStageLabelForStorageIndex(selectedStageIndex, updatedPairs);
                    const winner = reportData.winner;
                    const loser = pair.team1 === winner ? pair.team2 : pair.team1;

                    // In double elimination the LB Final loser finishes 3rd (LB Final winner advances to the Grand Final)
                    const thirdPlaceFinisher = resolveThirdPlaceFinisher({
                        hasLoserBracket,
                        stage: currentStage,
                        winner,
                        team1: pair.team1,
                        team2: pair.team2
                    });

                    if (shouldAwardThirdPlaceForStage(hasLoserBracket, currentStage) && thirdPlaceFinisher) {
                        console.log(`${currentStage} game completed. 3rd place: ${thirdPlaceFinisher}`);

                        try {
                            await ensureThirdPlaceWinnerRecorded(thirdPlaceFinisher);

                            const prizes = await pullTournamentPrizes(tournamentId);
                            const prizeAmount = Number(prizes?.['3rd Place']) || 0;
                            console.log('Third Place Prize:', prizeAmount);

                            if (prizeAmount > 0) {
                                const confirmThirdPlacePrize = confirmWindow(
                                    `Award Third Place prize ($${prizeAmount}) to ${thirdPlaceFinisher}?\n\nThis will update the player's prize record.\n\nAward prize?`
                                );

                                if (confirmThirdPlacePrize) {
                                    const playerId = await lookForUserId(thirdPlaceFinisher);
                                    if (!playerId) {
                                        console.log('Player ID not found for 3rd place prize payout');
                                        alert(
                                            `3rd place recorded as ${thirdPlaceFinisher}, but prize payout skipped (player account not found).`
                                        );
                                    } else {
                                        const playerData = await loadUserById(playerId);
                                        if (!playerData) {
                                            alert('Could not load player data for prize award');
                                        } else {
                                            if (!playerData.prizes) {
                                                playerData.prizes = [];
                                            }
                                            playerData.prizes.push({
                                                tournamentName: tournamentName,
                                                place: '3rd Place',
                                                prizeAmount: prizeAmount
                                            });

                                            const currentTotal = await getPlayerPrizeTotal(playerId);
                                            const newTotal = parseFloat(currentTotal || 0) + parseFloat(prizeAmount);
                                            playerData.totalPrize = newTotal;

                                            await authFetch(`${FIREBASE_DATABASE_URL}/users/${playerId}.json`, {
                                                method: 'PUT',
                                                body: JSON.stringify(playerData),
                                                headers: { 'Content-Type': 'application/json' }
                                            });
                                            console.log('Player record updated with 3rd place prize');
                                        }
                                    }
                                } else {
                                    console.log('Third Place prize award cancelled by user');
                                }
                            }
                        } catch (error) {
                            console.error('Error awarding Third Place prize:', error);
                            alert('Error awarding Third Place prize: ' + error.message);
                        }

                        console.log('Third Place placement processed');
                        await updatePairProgressStage(tournamentId, selectedPairId, 'prizes');
                    } else if (currentStage === 'Final' || (hasLoserBracket && currentStage === 'Grand Final')) {
                        // Award Final prizes to winner (1st place) and loser (2nd place)
                        console.log(`${currentStage} game completed. Winner: ${winner}, Runner-up: ${loser}`);

                        const confirmFinalPrizes = confirmWindow(
                            `Award Final prizes?\n\n1st Place: ${winner}\n2nd Place: ${loser}\n\nThis will update tournament winners and player prize records.\n\nAward prizes?`
                        );

                        if (confirmFinalPrizes) {
                            try {
                                // Get tournament prizes
                                const prizes = await pullTournamentPrizes(tournamentId);
                                const firstPlacePrize = prizes['1st Place'];
                                const secondPlacePrize = prizes['2nd Place'];

                                console.log('1st Place Prize:', firstPlacePrize);
                                console.log('2nd Place Prize:', secondPlacePrize);

                                // Award 1st place prize
                                const firstPlacePlayerId = await lookForUserId(winner);
                                if (firstPlacePlayerId) {
                                    const winnerData = await loadUserById(firstPlacePlayerId);
                                    if (winnerData) {
                                        // Initialize prizes array if it doesn't exist
                                        if (!winnerData.prizes) {
                                            winnerData.prizes = [];
                                        }

                                        // Add new prize
                                        winnerData.prizes.push({
                                            tournamentName: tournamentName,
                                            place: '1st Place',
                                            prizeAmount: firstPlacePrize
                                        });

                                        // Calculate new total prize
                                        const winnerCurrentTotal = await getPlayerPrizeTotal(firstPlacePlayerId);
                                        const winnerNewTotal =
                                            parseFloat(winnerCurrentTotal || 0) + parseFloat(firstPlacePrize);
                                        winnerData.totalPrize = winnerNewTotal;

                                        console.log('Updated winner data:', winnerData);

                                        // Update tournament 1st place winner
                                        const confirmUpdateWinner = confirmWindow(
                                            `Update tournament 1st place winner?\n\nWinner: ${winner}\nPrize: ${firstPlacePrize}\n\nUpdate?`
                                        );

                                        if (confirmUpdateWinner) {
                                            await authFetch(
                                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/winners/1st place.json`,
                                                {
                                                    method: 'PUT',
                                                    body: JSON.stringify(winner),
                                                    headers: { 'Content-Type': 'application/json' }
                                                }
                                            );
                                            console.log('Tournament 1st place winner updated');
                                        }

                                        // Update winner record
                                        const confirmUpdateWinnerPlayer = confirmWindow(
                                            `Update winner record with prize?\n\nPlayer: ${winner}\nOld Total: ${winnerCurrentTotal}\nNew Total: ${winnerNewTotal}\n\nUpdate?`
                                        );

                                        if (confirmUpdateWinnerPlayer) {
                                            await authFetch(
                                                `${FIREBASE_DATABASE_URL}/users/${firstPlacePlayerId}.json`,
                                                {
                                                    method: 'PUT',
                                                    body: JSON.stringify(winnerData),
                                                    headers: { 'Content-Type': 'application/json' }
                                                }
                                            );
                                            console.log('Winner record updated with 1st place prize');
                                        }
                                    } else {
                                        console.log('Winner data not found');
                                        alert('Could not load winner data for prize award');
                                    }
                                } else {
                                    console.log('Winner ID not found');
                                    alert('Could not find winner ID for prize award');
                                }

                                // Award 2nd place prize
                                const secondPlacePlayerId = await lookForUserId(loser);
                                if (secondPlacePlayerId) {
                                    const loserData = await loadUserById(secondPlacePlayerId);
                                    if (loserData) {
                                        // Initialize prizes array if it doesn't exist
                                        if (!loserData.prizes) {
                                            loserData.prizes = [];
                                        }

                                        // Add new prize
                                        loserData.prizes.push({
                                            tournamentName: tournamentName,
                                            place: '2nd Place',
                                            prizeAmount: secondPlacePrize
                                        });

                                        // Calculate new total prize
                                        const loserCurrentTotal = await getPlayerPrizeTotal(secondPlacePlayerId);
                                        const loserNewTotal =
                                            parseFloat(loserCurrentTotal || 0) + parseFloat(secondPlacePrize);
                                        loserData.totalPrize = loserNewTotal;

                                        console.log('Updated runner-up data:', loserData);

                                        // Update tournament 2nd place winner
                                        const confirmUpdateRunnerUp = confirmWindow(
                                            `Update tournament 2nd place winner?\n\nRunner-up: ${loser}\nPrize: ${secondPlacePrize}\n\nUpdate?`
                                        );

                                        if (confirmUpdateRunnerUp) {
                                            await authFetch(
                                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/winners/2nd place.json`,
                                                {
                                                    method: 'PUT',
                                                    body: JSON.stringify(loser),
                                                    headers: { 'Content-Type': 'application/json' }
                                                }
                                            );
                                            console.log('Tournament 2nd place winner updated');
                                        }

                                        // Update runner-up record
                                        const confirmUpdateLoserPlayer = confirmWindow(
                                            `Update runner-up record with prize?\n\nPlayer: ${loser}\nOld Total: ${loserCurrentTotal}\nNew Total: ${loserNewTotal}\n\nUpdate?`
                                        );

                                        if (confirmUpdateLoserPlayer) {
                                            await authFetch(
                                                `${FIREBASE_DATABASE_URL}/users/${secondPlacePlayerId}.json`,
                                                {
                                                    method: 'PUT',
                                                    body: JSON.stringify(loserData),
                                                    headers: { 'Content-Type': 'application/json' }
                                                }
                                            );
                                            console.log('Runner-up record updated with 2nd place prize');
                                        }
                                    } else {
                                        console.log('Runner-up data not found');
                                        alert('Could not load runner-up data for prize award');
                                    }
                                } else {
                                    console.log('Runner-up ID not found');
                                    alert('Could not find runner-up ID for prize award');
                                }
                            } catch (error) {
                                console.error('Error awarding Final prizes:', error);
                                alert('Error awarding Final prizes: ' + error.message);
                            }

                            console.log('Final prizes awarded');
                            await updatePairProgressStage(tournamentId, selectedPairId, 'prizes');

                            if (!skipTournamentStatus) {
                                // Update tournament status to "Tournament Finished"
                                const confirmStatusUpdate = confirmWindow(
                                    `Update tournament status to 'Tournament Finished'?\n\nThis will mark the tournament as complete.\n\nUpdate status?`
                                );

                                if (confirmStatusUpdate) {
                                    try {
                                        await authFetch(
                                            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/status.json`,
                                            {
                                                method: 'PUT',
                                                body: JSON.stringify('Tournament Finished'),
                                                headers: { 'Content-Type': 'application/json' }
                                            }
                                        );
                                        console.log('Tournament status updated to Tournament Finished');
                                        await syncSeasonCupPointsQuietly();

                                        // Automatically snapshot current leaderboard rankings after tournament finishes
                                        try {
                                            const snapshotResult = await snapshotLeaderboardRanks();
                                            if (snapshotResult.success) {
                                                console.log(
                                                    `Leaderboard snapshot taken after tournament: ${snapshotResult.successCount} players, ${snapshotResult.errorCount} errors`
                                                );
                                            } else {
                                                console.error(
                                                    'Failed to snapshot leaderboard after tournament:',
                                                    snapshotResult.error
                                                );
                                            }
                                        } catch (error) {
                                            console.error('Error during leaderboard snapshot after tournament:', error);
                                        }

                                        // Recalculate stars for all players based on new ratings
                                        const confirmRecalculateStars = confirmWindow(
                                            `Recalculate stars for all players based on updated ratings?\n\nThis will update every player's star count.`
                                        );

                                        if (confirmRecalculateStars) {
                                            try {
                                                const result = await recalculatePlayerStars();
                                                console.log(
                                                    `All player stars recalculated successfully. Updated ${result.updatedCount} players.`
                                                );
                                                alert('Player stars recalculated successfully!');
                                            } catch (error) {
                                                console.error('Error recalculating stars:', error);
                                                alert('Error recalculating stars: ' + error.message);
                                            }
                                        } else {
                                            console.log('Star recalculation cancelled by user');
                                        }
                                    } catch (error) {
                                        console.error('Error updating tournament status:', error);
                                        alert('Error updating tournament status: ' + error.message);
                                    }
                                } else {
                                    console.log('Tournament status update cancelled by user');
                                }
                                await updatePairProgressStage(tournamentId, selectedPairId, 'tournament_status');
                            }
                        } else {
                            console.log('Final prizes award cancelled by user');
                        }
                    }
                }
            } // end if (reportData.winner)

            // All stages done — mark pair and games as Processed only when there's an overall winner
            if (reportData.winner) {
                const bountyFields = applyBountyClaimOnMatchFinish(matchRegulationsTournament, pair, playersObj);
                Object.assign(pair, bountyFields);
                const finishedAt = pair.finishedAt || new Date().toISOString();
                pair.finishedAt = finishedAt;
                pair.gameStatus = 'Processed';
                reportData.games.forEach((game) => {
                    game.gameStatus = 'Processed';
                    if (!game.reportedAt) {
                        game.reportedAt = finishedAt;
                    }
                });
                const storedPair = updatedPairs[selectedStageIndex]?.[selectedPairIndex];
                if (storedPair) {
                    Object.assign(storedPair, bountyFields);
                    storedPair.finishedAt = finishedAt;
                    storedPair.gameStatus = 'Processed';
                }
            }
            // Sync games back into updatedPairs
            updatedPairs[selectedStageIndex][selectedPairIndex].games = pair.games;

            // Post to Firebase
            if (!skipBracket) {
                const confirmBracketUpdate =
                    reportData.mockMode ||
                    confirmWindow(
                        `Update tournament bracket in database?\n\nThis will save all changes to the tournament.\n\nUpdate bracket?`
                    );
                if (confirmBracketUpdate) {
                    const response = await authFetch(
                        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bracket/playoffPairs.json`,
                        {
                            method: 'PUT',
                            body: JSON.stringify(updatedPairs),
                            headers: {
                                'Content-Type': 'application/json'
                            }
                        }
                    );

                    if (response.ok) {
                        await updatePairProgressStage(tournamentId, selectedPairId, 'bracket');
                        await savePairProgress(tournamentId, selectedPairId, null); // clear saved progress on success
                        setShowReportGameModal(false);
                        const skippedList = [
                            skipCastleStats && 'castle_stats',
                            skipRatings && 'ratings',
                            skipPlayerStats && 'player_stats',
                            skipGamePost && 'game_posted',
                            skipPrizes && 'prizes',
                            skipPromotion && 'promotion',
                            skipTournamentStatus && 'tournament_status',
                            skipBracket && 'bracket'
                        ].filter(Boolean);
                        const skippedMsg = reportData.mockMode
                            ? '\n\n(Test mode — bracket saved; global stats and castle availability were not updated.)'
                            : skippedList.length > 0
                              ? `\n\nAlready completed (skipped): ${skippedList.join(', ')}`
                              : '';
                        alert(`Game result reported successfully!${skippedMsg}`);
                    } else {
                        alert('Error updating tournament bracket');
                    }
                } else {
                    console.log('Bracket update skipped by user');
                    alert('Bracket update cancelled - local changes saved but not synced to database');
                    setShowReportGameModal(false);
                }
            } else {
                console.log('Bracket update step skipped (already done in previous session)');
                setShowReportGameModal(false);
                await savePairProgress(tournamentId, selectedPairId, null);
                const skippedList = [
                    skipCastleStats && 'castle_stats',
                    skipRatings && 'ratings',
                    skipPlayerStats && 'player_stats',
                    skipGamePost && 'game_posted',
                    skipPrizes && 'prizes',
                    skipPromotion && 'promotion',
                    skipTournamentStatus && 'tournament_status',
                    skipBracket && 'bracket'
                ].filter(Boolean);
                const skippedMsg = reportData.mockMode
                    ? '\n\n(Test mode — bracket saved; global stats and castle availability were not updated.)'
                    : skippedList.length > 0
                      ? `\n\nAlready completed (skipped): ${skippedList.join(', ')}`
                      : '';
                alert(`Game result reported successfully!${skippedMsg}`);
            }
        } catch (error) {
            setDetailedProgressStage('Error', { error: error.message });
            console.error('Error reporting game result:', error);
            alert('Error reporting game result');
        }
    };
    const rawSelectedReportPair =
        selectedStageIndex !== null && selectedPairIndex !== null
            ? playoffPairs[selectedStageIndex]?.[selectedPairIndex]
            : null;
    const selectedReportPair =
        rawSelectedReportPair &&
        isChampionsLeague &&
        championsLeaguePhase === 'knockout' &&
        !rawSelectedReportPair.group &&
        rawSelectedReportPair.type === 'bo-2'
            ? repairChampionsLeagueKnockoutPair(rawSelectedReportPair).pair
            : rawSelectedReportPair;
    const canShowReportModal =
        showReportGameModal &&
        selectedStageIndex !== null &&
        selectedPairIndex !== null &&
        selectedReportPair &&
        selectedReportPair.team1 &&
        selectedReportPair.team2 &&
        selectedReportPair.team1 !== 'TBD' &&
        selectedReportPair.team2 !== 'TBD';

    const clearReportUrlParams = () => {
        if (!searchParams.get('report') && !searchParams.get('game')) {
            return;
        }
        const next = new URLSearchParams(searchParams);
        next.delete('report');
        next.delete('game');
        setSearchParams(next, { replace: true });
    };

    const handleCloseReportModal = () => {
        reportDismissedRef.current = true;
        setShowReportGameModal(false);
        clearReportUrlParams();
    };

    const renderMatchScheduleControl = (pair, stageIndex, pairIndex) => {
        const canSchedule = canSchedulePairForPair(pair);

        return (
            <div className={classes.knockoutScheduleWrap}>
                <MatchScheduleControl
                    scheduledAt={pair?.scheduledAt}
                    scheduledBy={pair?.scheduledBy}
                    canEdit={canSchedule}
                    onSave={(iso) => handleSaveMatchSchedule(stageIndex, pairIndex, iso)}
                    showMissingHint={canSchedule}
                    emptyLabel="not decided yet"
                />
            </div>
        );
    };

    const _renderKnockoutReportButton = (pair, stageIndex, pairIndex) => {
        if (pair.team1 === 'TBD' || pair.team2 === 'TBD') {
            return null;
        }
        if (!canViewReportButtonForPair(pair)) {
            return null;
        }
        if (pair.gameStatus === 'Processed' && !authCtx.isAdmin) {
            return null;
        }
        const isProcessed = pair.gameStatus === 'Processed';
        return (
            <button
                type="button"
                className={`${classes.knockoutReportBtn} ${isProcessed ? classes.knockoutReportBtnMuted : ''}`}
                onClick={() => handleOpenReportGame(pair, stageIndex, pairIndex)}
            >
                {isProcessed ? 'Re-report Game' : 'Report Game'}
            </button>
        );
    };

    const _renderMatchFormatBadge = (pair) => {
        const label = getMatchFormatLabel(pair.type);
        const extraClass =
            pair.type === 'bo-5'
                ? classes.matchFormatBadgeBo5
                : pair.type === 'bo-3'
                  ? classes.matchFormatBadgeBo3
                  : '';
        return <div className={`${classes.matchFormatBadge} ${extraClass}`}>⚔ {label}</div>;
    };

    const _getKnockoutGameBlockClass = (isHighlighted) =>
        `${classes['game-block']} ${isHighlighted ? classes.gameBlockHighlighted : ''}`;

    return (
        <div
            className={`scrollable-list-class brackets-class ${classes.bracketShell} ${fullScreen ? classes.bracketShellFull : ''}`}
        >
            <div className={classes.fixedHeader}>
                {!startTournament && (
                    <div className={classes.headerBar}>
                        <div className={classes.headerSide} aria-hidden="true" />

                        <div className={classes.headerCenter}>
                            <div className={classes.headerTitle}>{tournamentName}</div>
                            {tournamentWinners && (
                                <div className={classes.headerWinners}>
                                    {!isPlaceholderWinnerName(tournamentWinners['1st place']) && (
                                        <span className={`${classes.headerWinnerGold} ${cupClasses.headerWinner}`}>
                                            <SwosPodiumCup tier="gold" size={16} />
                                            {tournamentWinners['1st place']}
                                        </span>
                                    )}
                                    {!isPlaceholderWinnerName(tournamentWinners['2nd place']) && (
                                        <span className={`${classes.headerWinnerSilver} ${cupClasses.headerWinner}`}>
                                            <SwosPodiumCup tier="silver" size={16} />
                                            {tournamentWinners['2nd place']}
                                        </span>
                                    )}
                                    {!isPlaceholderWinnerName(tournamentWinners['3rd place']) && (
                                        <span className={`${classes.headerWinnerBronze} ${cupClasses.headerWinner}`}>
                                            <SwosPodiumCup tier="bronze" size={16} />
                                            {tournamentWinners['3rd place']}
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className={`${classes.headerSide} ${classes.headerSideEnd}`}>
                            {authCtx.isAdmin && strictCastlePick && (
                                <button onClick={() => handleGetAvailableCastles()} className={classes.actionButton}>
                                    Get Available Castles
                                </button>
                            )}
                            {authCtx.isAdmin &&
                                (tournamentStatus === 'Tournament Finished' ||
                                    String(tournamentStatus || '').includes('Finished')) && (
                                    <button
                                        onClick={async () => {
                                            const confirmed = window.confirm(
                                                "Recalculate stars for ALL players based on their current ratings?\n\nThis will update every player's star count."
                                            );
                                            if (!confirmed) {
                                                return;
                                            }
                                            try {
                                                const result = await recalculatePlayerStars();
                                                alert(
                                                    `Stars recalculated successfully! Updated ${result.updatedCount} players.`
                                                );
                                            } catch (error) {
                                                console.error('Error recalculating stars:', error);
                                                alert('Error recalculating stars: ' + error.message);
                                            }
                                        }}
                                        className={`${classes.actionButton} ${classes.actionButtonSecondary}`}
                                    >
                                        Recalculate stars
                                    </button>
                                )}
                        </div>
                    </div>
                )}
            </div>

            <HotaMatchRegulations tournament={matchRegulationsTournament} />

            {isLiveDrawOpen && matchRegulationsTournament ? (
                <Modal
                    onClose={() => {
                        setIsLiveDrawOpen(false);
                        setSpinningWheelMode('kickoff');
                    }}
                >
                    <LiveDrawCeremony
                        tournamentId={tournamentId}
                        tournament={matchRegulationsTournament}
                        players={getConfirmedBracketParticipantsObject(playersObj)}
                        onStartTournament={onStartTournament}
                        presentationMode={spinningWheelMode}
                    />
                </Modal>
            ) : null}

            {strictCastlePick && showCastlesModal && (
                <div className={classes.castlesModalBackdrop} onClick={() => setShowCastlesModal(false)}>
                    <div className={classes.castlesModal} onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            className={classes.castlesModalClose}
                            onClick={() => setShowCastlesModal(false)}
                            aria-label="Close"
                        >
                            ×
                        </button>
                        <div className={classes.castlesModalHeader}>
                            <h3 className={classes.castlesModalTitle}>Available Castles</h3>
                            <div className={classes.castlesModalLegend}>
                                <span className={classes.castlesModalLegendItem}>
                                    <span
                                        className={`${classes.castlesModalLegendSwatch} ${classes.castlesModalLegendLow}`}
                                    />
                                    Fewest games
                                </span>
                                <span className={classes.castlesModalLegendItem}>
                                    <span
                                        className={`${classes.castlesModalLegendSwatch} ${classes.castlesModalLegendHigh}`}
                                    />
                                    Most games
                                </span>
                                <span className={classes.castlesModalLegendItem}>
                                    <span
                                        className={`${classes.castlesModalLegendSwatch} ${classes.castlesModalLegendLive}`}
                                    />
                                    Live in progress
                                </span>
                            </div>
                        </div>
                        <ul className={classes.castlesModalList}>
                            {(() => {
                                const totals = availableCastles.map((castle) => castle.total + (castle.liveGames || 0));
                                const minTotal = Math.min(...totals);
                                const maxTotal = Math.max(...totals);

                                return availableCastles.map((castle, idx) => {
                                    const isLive = castle.liveGames > 0;
                                    const castleTotal = castle.total + (castle.liveGames || 0);
                                    const castleImage = getCastleImage(castle.name);
                                    const rowClass = [
                                        classes.castlesModalRow,
                                        isLive ? classes.castlesModalRowLive : '',
                                        castleTotal === minTotal ? classes.castlesModalRowLow : '',
                                        castleTotal === maxTotal ? classes.castlesModalRowHigh : ''
                                    ]
                                        .filter(Boolean)
                                        .join(' ');

                                    return (
                                        <li key={idx} className={rowClass}>
                                            <div className={classes.castlesModalMain}>
                                                {castleImage ? (
                                                    <img
                                                        src={castleImage}
                                                        alt=""
                                                        className={classes.castlesModalThumb}
                                                    />
                                                ) : (
                                                    <div
                                                        className={classes.castlesModalThumbFallback}
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className={classes.castlesModalName}>
                                                    {castle.name}
                                                    {isLive && (
                                                        <span className={classes.castlesModalLiveBadge}>
                                                            <span className={classes.liveDot} />
                                                            Live ({castle.liveGames})
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                            <span className={classes.castlesModalStats}>
                                                Games: {castle.total}
                                                {isLive && (
                                                    <span className={classes.castlesModalLiveCount}>
                                                        +{castle.liveGames}
                                                    </span>
                                                )}
                                            </span>
                                        </li>
                                    );
                                });
                            })()}
                        </ul>
                        <div className={classes.castlesModalFooter}>
                            <button
                                type="button"
                                className={`${classes.actionButton} ${classes.castlesModalFooterBtn}`}
                                onClick={() => setShowCastlesModal(false)}
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {!startTournament &&
                tournamentStatus === 'Registration finished!' &&
                !isLeague &&
                !isSwiss &&
                !isChampionsLeague &&
                !isManualBracketSeed && (
                    <button onClick={handleStartTournament} className={classes.actionButton}>
                        Start Tournament
                    </button>
                )}
            {isManualBracketSeed &&
                !isLeague &&
                !isSwiss &&
                !isChampionsLeague &&
                playoffPairs.length === 0 &&
                (tournamentStatus === 'Registration finished!' || String(tournamentStatus || '').includes('Started')) &&
                authCtx.isAdmin && (
                    <div
                        style={{
                            textAlign: 'center',
                            margin: '1rem 0',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '0.75rem'
                        }}
                    >
                        <p style={{ margin: 0, color: 'var(--color-text-muted)', maxWidth: '36rem' }}>
                            {manualSeedPreviewPairs?.length
                                ? 'Review the draw below. Shuffle again if you want different matchups, then start the bracket.'
                                : 'Standard / manual seed: shuffle opening matchups first, then start the bracket when you are happy with the draw.'}
                        </p>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'center' }}>
                            <button
                                type="button"
                                className={classes.actionButton}
                                disabled={isSeedingManualBracket || isCommittingManualBracket}
                                onClick={handleManualBracketShufflePreview}
                            >
                                {isSeedingManualBracket
                                    ? 'Shuffling…'
                                    : manualSeedPreviewPairs?.length
                                      ? 'Shuffle again'
                                      : 'Shuffle'}
                            </button>
                            {manualSeedPreviewPairs?.length > 0 && (
                                <button
                                    type="button"
                                    className={classes.actionButton}
                                    disabled={isSeedingManualBracket || isCommittingManualBracket}
                                    onClick={handleManualBracketCommit}
                                >
                                    {isCommittingManualBracket ? 'Starting…' : 'Start bracket'}
                                </button>
                            )}
                        </div>
                    </div>
                )}

            {isTournamentMetaLoading ? (
                <h6>Loading tournament view...</h6>
            ) : stageLabels.length === 0 && !isLeague && !isSwiss && !isChampionsLeague ? (
                <h6>Tournament registration hasn't started</h6>
            ) : usesScheduleView ? (
                <div className={classes.bracketBody}>
                    {isChampionsLeague && (
                        <p style={{ textAlign: 'center', margin: '0 0 1rem', color: 'var(--color-text-muted)' }}>
                            {championsLeaguePhase === 'knockout'
                                ? isChampionsLeagueTwoGroup
                                    ? 'Group stage results — knockout is in progress'
                                    : 'Group stage results — knockout is in progress'
                                : isChampionsLeagueTwoGroup && championsLeaguePhase === 'group1'
                                  ? 'First group stage — top 2 from each group advance to the second group stage'
                                  : isChampionsLeagueTwoGroup && championsLeaguePhase === 'group2'
                                    ? 'Second group stage — top 2 from each group advance to knockout'
                                    : 'Group stage — top 2 from each group advance to knockout'}
                        </p>
                    )}
                    {isChampionsLeague && championsLeaguePhase === 'knockout' && (
                        <div style={{ textAlign: 'center', margin: '0 0 1rem' }}>
                            <button
                                type="button"
                                className={classes.actionButton}
                                onClick={() => setUsesScheduleView(false)}
                            >
                                View knockout stage
                            </button>
                        </div>
                    )}
                    {isCsSwiss && swissPhase === 'playoffs' && (
                        <div className={classes.knockoutNav}>
                            <button
                                type="button"
                                className={classes.knockoutNavBtn}
                                disabled
                                aria-label="Swiss standings"
                            >
                                ←
                            </button>
                            <div className={classes.knockoutNavCenter}>
                                <div className={classes.knockoutStageTitle}>Swiss standings</div>
                                <div className={classes.knockoutStageMeta}>Qualification results</div>
                            </div>
                            <button
                                type="button"
                                className={classes.knockoutNavBtn}
                                onClick={() => setUsesScheduleView(false)}
                                aria-label="View playoffs"
                            >
                                →
                            </button>
                        </div>
                    )}
                    {isSwiss && swissTotalRounds > 0 && isCsSwiss ? (
                        <CsSwissRulesBlock
                            round={swissCurrentRound}
                            winTarget={swissWinTarget}
                            lossLimit={swissLossLimit}
                            playerCount={maxPlayers}
                            phase={swissPhase === 'playoffs' ? 'playoffs' : 'swiss'}
                        />
                    ) : (
                        isSwiss &&
                        swissTotalRounds > 0 && (
                            <p style={{ textAlign: 'center', margin: '0 0 1rem', color: 'var(--color-text-muted)' }}>
                                {`Swiss round ${swissCurrentRound} of ${swissTotalRounds}`}
                            </p>
                        )
                    )}
                    <LeagueBracket
                        pairs={isChampionsLeague ? activeChampionsSchedulePairs : playoffPairs[0] || []}
                        registeredPlayers={registeredPlayerNames}
                        playersObj={playersObj}
                        featureTournament={matchRegulationsTournament}
                        roundLabel={isSwiss ? 'Round' : 'Matchday'}
                        scheduleTitle={
                            isChampionsLeague
                                ? isChampionsLeagueTwoGroup && championsLeaguePhase === 'group2'
                                    ? 'Champions League — second groups'
                                    : isChampionsLeagueTwoGroup
                                      ? 'Champions League — first groups'
                                      : 'Champions League groups'
                                : isCsSwiss
                                  ? 'CS Swiss views'
                                  : isSwiss
                                    ? 'Swiss views'
                                    : 'League views'
                        }
                        groupLabels={isChampionsLeague ? activeChampionsGroupLabels : []}
                        scoringMode={scheduleScoringMode}
                        isSwissFormat={isSwiss}
                        isCsSwissFormat={isCsSwiss}
                        swissWinTarget={swissWinTarget}
                        swissLossLimit={swissLossLimit}
                        swissRoundDeadlines={swissRoundDeadlines}
                        highlightPair={urlHighlightPair}
                        storageStageIndex={championsScheduleStageIndex}
                        defaultTab="standings"
                        onSelectPair={(pairIdx) => {
                            const pair = (
                                activeChampionsSchedulePairs.length ? activeChampionsSchedulePairs : playoffPairs[0]
                            )?.[pairIdx];
                            if (pair) {
                                handleOpenReportGame(pair, championsScheduleStageIndex, pairIdx);
                            }
                        }}
                        canViewReportButton={canViewReportButtonForPair}
                        canSchedulePair={canSchedulePairForPair}
                        onSaveSchedule={(pairIdx, iso) =>
                            handleSaveMatchSchedule(championsScheduleStageIndex, pairIdx, iso)
                        }
                    />
                    {authCtx.isAdmin &&
                        isChampionsLeagueTwoGroup &&
                        championsLeaguePhase === 'group1' &&
                        tournamentStatus !== 'Tournament Finished' &&
                        isChampionsLeagueGroupStageComplete(playoffPairs[0] || [], 1) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button className={classes.actionButton} onClick={handleStartChampionsSecondGroup}>
                                    Start second group stage
                                </button>
                            </div>
                        )}
                    {authCtx.isAdmin &&
                        isChampionsLeague &&
                        ((!isChampionsLeagueTwoGroup &&
                            (championsLeaguePhase === 'group' || championsLeaguePhase === 'group1')) ||
                            (isChampionsLeagueTwoGroup && championsLeaguePhase === 'group2')) &&
                        tournamentStatus !== 'Tournament Finished' &&
                        isChampionsLeagueGroupStageComplete(
                            isChampionsLeagueTwoGroup ? playoffPairs[1] || [] : playoffPairs[0] || [],
                            isChampionsLeagueTwoGroup ? 2 : null
                        ) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button className={classes.actionButton} onClick={handleStartChampionsKnockout}>
                                    Start knockout stage
                                </button>
                            </div>
                        )}
                    {canManageSwiss &&
                        isSwiss &&
                        !isCsSwiss &&
                        tournamentStatus !== 'Tournament Finished' &&
                        swissCurrentRound < swissTotalRounds &&
                        isSwissRoundComplete(playoffPairs[0] || [], swissCurrentRound) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button className={classes.actionButton} onClick={handleGenerateNextSwissRound}>
                                    Generate round {swissCurrentRound + 1}
                                </button>
                            </div>
                        )}
                    {canManageSwiss &&
                        isCsSwiss &&
                        swissPhase === 'swiss' &&
                        tournamentStatus !== 'Tournament Finished' &&
                        isSwissRoundComplete(playoffPairs[0] || [], swissCurrentRound) &&
                        !isCsSwissComplete(
                            playoffPairs[0] || [],
                            registeredPlayerNames,
                            swissWinTarget,
                            swissLossLimit
                        ) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button className={classes.actionButton} onClick={handleGenerateNextSwissRound}>
                                    Generate CS Swiss round {swissCurrentRound + 1}
                                </button>
                            </div>
                        )}
                    {canManageSwiss &&
                        isCsSwiss &&
                        swissPhase === 'swiss' &&
                        tournamentStatus !== 'Tournament Finished' &&
                        isCsSwissComplete(
                            playoffPairs[0] || [],
                            registeredPlayerNames,
                            swissWinTarget,
                            swissLossLimit
                        ) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button className={classes.actionButton} onClick={handleStartCsSwissPlayoffs}>
                                    Start CS Swiss playoffs
                                </button>
                            </div>
                        )}
                    {authCtx.isAdmin &&
                        (isLeague || isSwiss) &&
                        !isCsSwiss &&
                        tournamentStatus !== 'Tournament Finished' &&
                        (playoffPairs[0] || []).length > 0 &&
                        (playoffPairs[0] || []).every((p) => p.winner) &&
                        (!isSwiss || swissCurrentRound >= swissTotalRounds) && (
                            <div style={{ textAlign: 'center', padding: '1.5rem 0 0.5rem' }}>
                                <button
                                    className={classes.actionButton}
                                    style={{ background: 'linear-gradient(135deg, #f59e0b 0%, #b45309 100%)' }}
                                    onClick={handleFinishLeague}
                                    disabled={isFinishingTournament}
                                >
                                    {isFinishingTournament ? (
                                        <span className={classes.actionButtonLoadingContent}>
                                            <span className={classes.actionButtonSpinner} aria-hidden="true" />
                                            {isSwiss ? 'Finishing Swiss...' : 'Finishing League...'}
                                        </span>
                                    ) : isSwiss ? (
                                        '🏆 Finish Swiss'
                                    ) : (
                                        '🏆 Finish League'
                                    )}
                                </button>
                            </div>
                        )}
                </div>
            ) : (
                (() => {
                    const scheduleStageOffset = getScheduleStageOffset();
                    const knockoutPairSource =
                        manualSeedPreviewPairs?.length && playoffPairs.length === 0 && isManualBracketSeed
                            ? manualSeedPreviewPairs
                            : playoffPairs;
                    const bracketPairs =
                        scheduleStageOffset > 0 ? knockoutPairSource.slice(scheduleStageOffset) : knockoutPairSource;
                    const storageStage = (labelIndex) => labelIndex + scheduleStageOffset;

                    const knockoutPages = getKnockoutBracketPages(stageLabels, isMobileKnockoutView);
                    const clampedStage = Math.min(activeBracketStage, Math.max(0, knockoutPages.length - 1));
                    const currentPage = knockoutPages[clampedStage] || { left: null, right: null };
                    const currentDisplayStage = currentPage.left;
                    const stageIndex = currentDisplayStage != null ? stageLabels.indexOf(currentDisplayStage) : -1;
                    const thirdPlaceIndex = stageLabels.indexOf('Third Place');
                    const nextDisplayStage = currentPage.right;
                    const nextStageIndex = nextDisplayStage != null ? stageLabels.indexOf(nextDisplayStage) : -1;
                    const formatKnockoutTitle = (label) =>
                        label === 'Final' ? 'Final' : formatStageLabelForDisplay(label);

                    // Shared bracket layout constants
                    const BLOCK_H = 96;
                    const BLOCK_GAP = 6;
                    const leftMatchCount = bracketPairs[stageIndex]?.length ?? 0;
                    const rightMatchCount = nextStageIndex !== -1 ? (bracketPairs[nextStageIndex]?.length ?? 0) : 0;
                    const leftColHeight = leftMatchCount * BLOCK_H + Math.max(0, leftMatchCount - 1) * BLOCK_GAP;
                    const bracketRatio = rightMatchCount > 0 ? leftMatchCount / rightMatchCount : 2;
                    // When the right column has MORE pairs than the left (double elim: WB Final → LB R1),
                    // the funnel positioning math doesn't apply and the left stage doesn't feed the right
                    // one, so the column is stacked normally and the connector lines are hidden.
                    const nextColumnStacked = rightMatchCount > leftMatchCount;
                    // Pixel distance from top of right column to top of right block i
                    const getRightBlockTop = (i) =>
                        ((2 * i * bracketRatio + bracketRatio - 1) * (BLOCK_H + BLOCK_GAP)) / 2;
                    // SVG Y% for left block i (out of leftColHeight)
                    const getSvgLeftY = (i) =>
                        (((i * (BLOCK_H + BLOCK_GAP) + BLOCK_H / 2) / leftColHeight) * 100).toFixed(2);
                    // SVG Y% for right block i (center of absolutely-positioned block, out of leftColHeight)
                    const getSvgRightY = (i) =>
                        (((getRightBlockTop(i) + BLOCK_H / 2) / leftColHeight) * 100).toFixed(2);

                    const canReturnToScheduleFromKnockout =
                        clampedStage === 0 &&
                        ((isChampionsLeague && championsLeaguePhase === 'knockout') ||
                            (isCsSwiss && swissPhase === 'playoffs'));

                    return (
                        <div className={`${classes.bracketBody} ${classes.knockoutScroll}`} style={{ width: '100%' }}>
                            {scheduleStageOffset > 0 && isCsSwiss ? (
                                <CsSwissRulesBlock
                                    round={swissCurrentRound}
                                    winTarget={swissWinTarget}
                                    lossLimit={swissLossLimit}
                                    playerCount={maxPlayers}
                                    phase="playoffs"
                                />
                            ) : (
                                scheduleStageOffset > 0 && (
                                    <p className={classes.knockoutBanner}>
                                        Knockout stage — group winners vs runners-up from other groups
                                    </p>
                                )
                            )}
                            <div className={classes.knockoutNav}>
                                <button
                                    type="button"
                                    className={classes.knockoutNavBtn}
                                    onClick={() => {
                                        if (canReturnToScheduleFromKnockout) {
                                            setUsesScheduleView(true);
                                            setUrlHighlightPair(null);
                                            return;
                                        }
                                        setActiveBracketStage((prev) => Math.max(0, prev - 1));
                                    }}
                                    disabled={clampedStage === 0 && !canReturnToScheduleFromKnockout}
                                    aria-label={
                                        canReturnToScheduleFromKnockout
                                            ? isCsSwiss
                                                ? 'Back to Swiss standings'
                                                : 'Back to group tables'
                                            : 'Previous stage'
                                    }
                                >
                                    ←
                                </button>
                                <div className={classes.knockoutNavCenter}>
                                    <div className={classes.knockoutStageTitle}>
                                        {isMobileKnockoutView
                                            ? currentDisplayStage === 'Final'
                                                ? 'Final & Third Place'
                                                : formatKnockoutTitle(currentDisplayStage)
                                            : nextDisplayStage !== null
                                              ? `${formatKnockoutTitle(currentDisplayStage)} → ${formatKnockoutTitle(nextDisplayStage)}`
                                              : currentDisplayStage === 'Final'
                                                ? 'Final & Third Place'
                                                : formatKnockoutTitle(currentDisplayStage)}
                                    </div>
                                    <div className={classes.knockoutStageMeta}>
                                        View {clampedStage + 1} of {Math.max(1, knockoutPages.length)}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className={classes.knockoutNavBtn}
                                    onClick={() =>
                                        setActiveBracketStage((prev) =>
                                            Math.min(Math.max(0, knockoutPages.length - 1), prev + 1)
                                        )
                                    }
                                    disabled={knockoutPages.length === 0 || clampedStage === knockoutPages.length - 1}
                                    aria-label="Next stage"
                                >
                                    →
                                </button>
                            </div>

                            <div className={classes.knockoutDots}>
                                {knockoutPages.map((page, idx) => (
                                    <button
                                        key={`${page.left}-${page.right || 'solo'}-${idx}`}
                                        type="button"
                                        className={`${classes.knockoutDot} ${idx === clampedStage ? classes.knockoutDotActive : ''}`}
                                        onClick={() => setActiveBracketStage(idx)}
                                        title={
                                            page.right
                                                ? `${formatStageLabelForDisplay(page.left)} → ${formatStageLabelForDisplay(page.right)}`
                                                : formatStageLabelForDisplay(page.left)
                                        }
                                        aria-label={
                                            page.right
                                                ? `Go to ${formatStageLabelForDisplay(page.left)} → ${formatStageLabelForDisplay(page.right)}`
                                                : `Go to ${formatStageLabelForDisplay(page.left)}`
                                        }
                                    />
                                ))}
                            </div>

                            <div
                                className={`${classes.knockoutColumns} ${isMobileKnockoutView ? classes.knockoutColumnsMobile : ''}`}
                            >
                                <div className={classes['bracket-stage-single']}>
                                    <h3 className={classes.knockoutColumnTitle}>
                                        {formatKnockoutTitle(currentDisplayStage)}
                                    </h3>
                                    {currentDisplayStage === 'Final' ? (
                                        /* === FINAL + THIRD PLACE === */
                                        <div>
                                            {(bracketPairs[stageIndex] || []).map((pair, pairIndex) => {
                                                const { team1, team2 } = pair;
                                                const hasTruthyPlayers =
                                                    (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                const isFinalHighlighted =
                                                    highlightedPairRef.current?.stageIndex ===
                                                        storageStage(stageIndex) &&
                                                    highlightedPairRef.current?.pairIndex === pairIndex;
                                                return (
                                                    <div
                                                        key={`final-${pairIndex}`}
                                                        id={`pair-s${storageStage(stageIndex)}-p${pairIndex}`}
                                                        className={classes['game-block']}
                                                        style={{
                                                            position: 'relative',
                                                            ...(isFinalHighlighted && {
                                                                outline: '3px solid #ffd700',
                                                                boxShadow: '0 0 18px rgba(255,215,0,0.55)'
                                                            })
                                                        }}
                                                    >
                                                        {renderMatchScheduleControl(
                                                            pair,
                                                            storageStage(stageIndex),
                                                            pairIndex
                                                        )}
                                                        <div className={classes.knockoutMatchLayout}>
                                                            <div
                                                                className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                            >
                                                                <PlayerBracket
                                                                    pair={pair}
                                                                    team={'team1'}
                                                                    pairIndex={pairIndex}
                                                                    hasTruthyPlayers={hasTruthyPlayers}
                                                                    stageIndex={storageStage(stageIndex)}
                                                                    setPlayoffPairs={setPlayoffPairs}
                                                                    handleCastleChange={handleCastleChange}
                                                                    handleScoreChange={handleScoreChange}
                                                                    handleBlur={handleBlur}
                                                                    handleRadioChange={handleRadioChange}
                                                                    stage={'Final'}
                                                                    teamIndex={1}
                                                                    getWinner={getWinner}
                                                                    clickedRadioButton={clickedRadioButton}
                                                                    playersObj={playersObj}
                                                                    featureTournament={matchRegulationsTournament}
                                                                />
                                                                <PlayerBracket
                                                                    pair={pair}
                                                                    team={'team2'}
                                                                    pairIndex={pairIndex}
                                                                    hasTruthyPlayers={hasTruthyPlayers}
                                                                    stageIndex={storageStage(stageIndex)}
                                                                    setPlayoffPairs={setPlayoffPairs}
                                                                    handleCastleChange={handleCastleChange}
                                                                    handleScoreChange={handleScoreChange}
                                                                    handleBlur={handleBlur}
                                                                    handleRadioChange={handleRadioChange}
                                                                    stage={'Final'}
                                                                    teamIndex={2}
                                                                    getWinner={getWinner}
                                                                    isManualScore={isManualScore}
                                                                    clickedRadioButton={clickedRadioButton}
                                                                    playersObj={playersObj}
                                                                    featureTournament={matchRegulationsTournament}
                                                                />
                                                            </div>
                                                            <div className={classes.knockoutMatchActions}>
                                                                {_renderKnockoutReportButton(
                                                                    pair,
                                                                    storageStage(stageIndex),
                                                                    pairIndex
                                                                )}
                                                            </div>
                                                            <div
                                                                style={{
                                                                    position: 'absolute',
                                                                    bottom: '0.5rem',
                                                                    right: '0.5rem',
                                                                    zIndex: 2
                                                                }}
                                                            >
                                                                {renderShowStatsButton(
                                                                    pair.team1,
                                                                    pair.team2,
                                                                    handleShowStats
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            <h3 className={classes.knockoutSubTitle}>Third Place</h3>
                                            {thirdPlaceIndex !== -1 &&
                                                (bracketPairs[thirdPlaceIndex] || []).map((pair, pairIndex) => {
                                                    const { team1, team2 } = pair;
                                                    const hasTruthyPlayers =
                                                        (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                    const isThirdHighlighted =
                                                        highlightedPairRef.current?.stageIndex ===
                                                            storageStage(thirdPlaceIndex) &&
                                                        highlightedPairRef.current?.pairIndex === pairIndex;
                                                    return (
                                                        <div
                                                            key={`thirdplace-${pairIndex}`}
                                                            id={`pair-s${storageStage(thirdPlaceIndex)}-p${pairIndex}`}
                                                            className={classes['game-block']}
                                                            style={{
                                                                position: 'relative',
                                                                ...(isThirdHighlighted && {
                                                                    outline: '3px solid #ffd700',
                                                                    boxShadow: '0 0 18px rgba(255,215,0,0.55)'
                                                                })
                                                            }}
                                                        >
                                                            {renderMatchScheduleControl(
                                                                pair,
                                                                storageStage(thirdPlaceIndex),
                                                                pairIndex
                                                            )}
                                                            <div className={classes.knockoutMatchLayout}>
                                                                <div
                                                                    className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                                >
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team1'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(thirdPlaceIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={'Third Place'}
                                                                        teamIndex={1}
                                                                        getWinner={getWinner}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[thirdPlaceIndex - 1]?.[
                                                                                pairIndex * 2
                                                                            ]
                                                                        }
                                                                        sourceIsLoser={true}
                                                                    />
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team2'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(thirdPlaceIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={'Third Place'}
                                                                        teamIndex={2}
                                                                        getWinner={getWinner}
                                                                        isManualScore={isManualScore}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[thirdPlaceIndex - 1]?.[
                                                                                pairIndex * 2 + 1
                                                                            ]
                                                                        }
                                                                        sourceIsLoser={true}
                                                                    />
                                                                </div>
                                                                <div className={classes.knockoutMatchActions}>
                                                                    {_renderKnockoutReportButton(
                                                                        pair,
                                                                        storageStage(thirdPlaceIndex),
                                                                        pairIndex
                                                                    )}
                                                                </div>
                                                                <div
                                                                    style={{
                                                                        position: 'absolute',
                                                                        bottom: '0.5rem',
                                                                        right: '0.5rem',
                                                                        zIndex: 2
                                                                    }}
                                                                >
                                                                    {renderShowStatsButton(
                                                                        pair.team1,
                                                                        pair.team2,
                                                                        handleShowStats
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>
                                    ) : (
                                        /* === OTHER STAGES === */
                                        <div
                                            style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '0.5rem' }}
                                        >
                                            {bracketPairs[stageIndex]?.map((pair, pairIndex) => {
                                                const { team1, team2 } = pair;
                                                const hasTruthyPlayers =
                                                    (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                const isOtherHighlighted =
                                                    highlightedPairRef.current?.stageIndex ===
                                                        storageStage(stageIndex) &&
                                                    highlightedPairRef.current?.pairIndex === pairIndex;
                                                return (
                                                    <div
                                                        key={pairIndex}
                                                        id={`pair-s${storageStage(stageIndex)}-p${pairIndex}`}
                                                        className={classes['game-block']}
                                                        style={{
                                                            position: 'relative',
                                                            minHeight: `${BLOCK_H}px`,
                                                            marginBottom: 0,
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            justifyContent: 'flex-start',
                                                            gap: '0.5rem',
                                                            ...(isOtherHighlighted && {
                                                                outline: '3px solid #ffd700',
                                                                boxShadow: '0 0 18px rgba(255,215,0,0.55)'
                                                            })
                                                        }}
                                                    >
                                                        {renderMatchScheduleControl(
                                                            pair,
                                                            storageStage(stageIndex),
                                                            pairIndex
                                                        )}
                                                        <div
                                                            style={{
                                                                position: 'absolute',
                                                                bottom: '0.5rem',
                                                                right: '0.5rem',
                                                                zIndex: 2
                                                            }}
                                                        >
                                                            {renderShowStatsButton(
                                                                pair.team1,
                                                                pair.team2,
                                                                handleShowStats
                                                            )}
                                                        </div>
                                                        <div className={classes.knockoutMatchLayout}>
                                                            <div
                                                                className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                            >
                                                                <PlayerBracket
                                                                    pair={pair}
                                                                    team={'team1'}
                                                                    pairIndex={pairIndex}
                                                                    hasTruthyPlayers={hasTruthyPlayers}
                                                                    stageIndex={storageStage(stageIndex)}
                                                                    setPlayoffPairs={setPlayoffPairs}
                                                                    handleCastleChange={handleCastleChange}
                                                                    handleScoreChange={handleScoreChange}
                                                                    handleBlur={handleBlur}
                                                                    handleRadioChange={handleRadioChange}
                                                                    stage={currentDisplayStage}
                                                                    teamIndex={1}
                                                                    getWinner={getWinner}
                                                                    clickedRadioButton={clickedRadioButton}
                                                                    playersObj={playersObj}
                                                                    featureTournament={matchRegulationsTournament}
                                                                    sourcePair={
                                                                        stageIndex > 0
                                                                            ? bracketPairs[stageIndex - 1]?.[
                                                                                  pairIndex * 2
                                                                              ]
                                                                            : undefined
                                                                    }
                                                                />
                                                                <PlayerBracket
                                                                    pair={pair}
                                                                    team={'team2'}
                                                                    pairIndex={pairIndex}
                                                                    hasTruthyPlayers={hasTruthyPlayers}
                                                                    stageIndex={storageStage(stageIndex)}
                                                                    setPlayoffPairs={setPlayoffPairs}
                                                                    handleCastleChange={handleCastleChange}
                                                                    handleScoreChange={handleScoreChange}
                                                                    handleBlur={handleBlur}
                                                                    handleRadioChange={handleRadioChange}
                                                                    stage={currentDisplayStage}
                                                                    teamIndex={2}
                                                                    getWinner={getWinner}
                                                                    isManualScore={isManualScore}
                                                                    clickedRadioButton={clickedRadioButton}
                                                                    playersObj={playersObj}
                                                                    featureTournament={matchRegulationsTournament}
                                                                    sourcePair={
                                                                        stageIndex > 0
                                                                            ? bracketPairs[stageIndex - 1]?.[
                                                                                  pairIndex * 2 + 1
                                                                              ]
                                                                            : undefined
                                                                    }
                                                                />
                                                            </div>
                                                            <div className={classes.knockoutMatchActions}>
                                                                {_renderKnockoutReportButton(
                                                                    pair,
                                                                    storageStage(stageIndex),
                                                                    pairIndex
                                                                )}
                                                            </div>
                                                        </div>
                                                        <div
                                                            style={{
                                                                position: 'absolute',
                                                                top: '0.5rem',
                                                                right: '0.5rem',
                                                                display: 'inline-flex',
                                                                alignItems: 'center',
                                                                gap: '4px',
                                                                background: 'rgba(0,0,0,0.55)',
                                                                border: `1px solid ${pair.type === 'bo-5' ? 'rgba(180,80,255,0.7)' : pair.type === 'bo-3' ? 'rgba(255,120,80,0.7)' : 'rgba(255,215,0,0.5)'}`,
                                                                borderRadius: '4px',
                                                                padding: '1px 7px',
                                                                fontSize: '0.65rem',
                                                                fontWeight: 'bold',
                                                                color:
                                                                    pair.type === 'bo-5'
                                                                        ? '#cc88ff'
                                                                        : pair.type === 'bo-3'
                                                                          ? '#ff9966'
                                                                          : '#FFD700',
                                                                letterSpacing: '1.5px',
                                                                zIndex: 2,
                                                                textTransform: 'uppercase'
                                                            }}
                                                        >
                                                            ⚔ {getMatchFormatLabel(pair.type)}
                                                        </div>
                                                        {pair.games &&
                                                            pair.games.some(
                                                                (g) => g.castle1 && g.castle2 && !g.castleWinner
                                                            ) && (
                                                                <span
                                                                    className={classes.liveDot}
                                                                    style={{
                                                                        position: 'absolute',
                                                                        top: '0.5rem',
                                                                        left: '0.5rem',
                                                                        zIndex: 3
                                                                    }}
                                                                />
                                                            )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                                {nextDisplayStage !== null &&
                                    currentDisplayStage !== 'Final' &&
                                    (() => {
                                        if (!leftMatchCount || !rightMatchCount || nextColumnStacked) {
                                            return null;
                                        }
                                        return (
                                            <svg
                                                className={classes.knockoutConnector}
                                                viewBox="0 0 100 100"
                                                preserveAspectRatio="none"
                                            >
                                                {Array.from({ length: leftMatchCount }, (_, i) => {
                                                    const leftY = getSvgLeftY(i);
                                                    // Equal columns (LB consolidation rounds) feed pair i → pair i;
                                                    // halving columns feed pairs 2i and 2i+1 → pair i
                                                    const rightMatchIdx =
                                                        rightMatchCount === leftMatchCount
                                                            ? i
                                                            : Math.min(Math.floor(i / 2), rightMatchCount - 1);
                                                    const rightY = getSvgRightY(rightMatchIdx);
                                                    return (
                                                        <path
                                                            key={i}
                                                            d={`M 0,${leftY} C 50,${leftY} 50,${rightY} 100,${rightY}`}
                                                            stroke="rgba(201, 162, 39, 0.35)"
                                                            strokeWidth="2"
                                                            fill="none"
                                                            vectorEffect="non-scaling-stroke"
                                                        />
                                                    );
                                                })}
                                            </svg>
                                        );
                                    })()}
                                {nextDisplayStage !== null && (
                                    <div className={classes['bracket-stage-single']}>
                                        {/* Column header */}
                                        <h3 className={classes.knockoutColumnTitle}>
                                            {formatKnockoutTitle(nextDisplayStage)}
                                        </h3>
                                        {nextDisplayStage === 'Final' ? (
                                            /* === FINAL + THIRD PLACE === */
                                            <div>
                                                {(bracketPairs[nextStageIndex] || []).map((pair, pairIndex) => {
                                                    const { team1, team2 } = pair;
                                                    const hasTruthyPlayers =
                                                        (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                    const isFinalNextHighlighted =
                                                        highlightedPairRef.current?.stageIndex ===
                                                            storageStage(nextStageIndex) &&
                                                        highlightedPairRef.current?.pairIndex === pairIndex;
                                                    return (
                                                        <div
                                                            key={`final-next-${pairIndex}`}
                                                            id={`pair-s${storageStage(nextStageIndex)}-p${pairIndex}`}
                                                            className={classes['game-block']}
                                                            style={{
                                                                position: 'relative',
                                                                ...(isFinalNextHighlighted && {
                                                                    outline: '3px solid #ffd700',
                                                                    boxShadow: '0 0 18px rgba(255,215,0,0.55)'
                                                                })
                                                            }}
                                                        >
                                                            {renderMatchScheduleControl(
                                                                pair,
                                                                storageStage(nextStageIndex),
                                                                pairIndex
                                                            )}
                                                            <div className={classes.knockoutMatchLayout}>
                                                                <div
                                                                    className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                                >
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team1'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(nextStageIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={'Final'}
                                                                        teamIndex={1}
                                                                        getWinner={getWinner}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[stageIndex]?.[pairIndex * 2]
                                                                        }
                                                                    />
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team2'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(nextStageIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={'Final'}
                                                                        teamIndex={2}
                                                                        getWinner={getWinner}
                                                                        isManualScore={isManualScore}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[stageIndex]?.[
                                                                                pairIndex * 2 + 1
                                                                            ]
                                                                        }
                                                                    />
                                                                </div>
                                                                <div className={classes.knockoutMatchActions}>
                                                                    {_renderKnockoutReportButton(
                                                                        pair,
                                                                        storageStage(nextStageIndex),
                                                                        pairIndex
                                                                    )}
                                                                </div>
                                                                <div
                                                                    style={{
                                                                        position: 'absolute',
                                                                        bottom: '0.5rem',
                                                                        right: '0.5rem',
                                                                        zIndex: 2
                                                                    }}
                                                                >
                                                                    {renderShowStatsButton(
                                                                        pair.team1,
                                                                        pair.team2,
                                                                        handleShowStats
                                                                    )}
                                                                </div>
                                                                <div
                                                                    style={{
                                                                        position: 'absolute',
                                                                        top: '0.5rem',
                                                                        right: '0.5rem',
                                                                        display: 'inline-flex',
                                                                        alignItems: 'center',
                                                                        gap: '4px',
                                                                        background: 'rgba(0,0,0,0.55)',
                                                                        border: `1px solid ${pair.type === 'bo-5' ? 'rgba(180,80,255,0.7)' : pair.type === 'bo-3' ? 'rgba(255,120,80,0.7)' : 'rgba(255,215,0,0.5)'}`,
                                                                        borderRadius: '4px',
                                                                        padding: '1px 7px',
                                                                        fontSize: '0.65rem',
                                                                        fontWeight: 'bold',
                                                                        color:
                                                                            pair.type === 'bo-5'
                                                                                ? '#cc88ff'
                                                                                : pair.type === 'bo-3'
                                                                                  ? '#ff9966'
                                                                                  : '#FFD700',
                                                                        letterSpacing: '1.5px',
                                                                        zIndex: 2,
                                                                        textTransform: 'uppercase'
                                                                    }}
                                                                >
                                                                    ⚔ {getMatchFormatLabel(pair.type)}
                                                                </div>
                                                                {pair.games &&
                                                                    pair.games.some(
                                                                        (g) => g.castle1 && g.castle2 && !g.castleWinner
                                                                    ) && (
                                                                        <span
                                                                            className={classes.liveDot}
                                                                            style={{
                                                                                position: 'absolute',
                                                                                top: '0.5rem',
                                                                                left: '0.5rem',
                                                                                zIndex: 3
                                                                            }}
                                                                        />
                                                                    )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                                <h3 className={classes.knockoutSubTitle}>Third Place</h3>
                                                {thirdPlaceIndex !== -1 &&
                                                    (bracketPairs[thirdPlaceIndex] || []).map((pair, pairIndex) => {
                                                        const { team1, team2 } = pair;
                                                        const hasTruthyPlayers =
                                                            (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                        const isThirdNextHighlighted =
                                                            highlightedPairRef.current?.stageIndex ===
                                                                storageStage(thirdPlaceIndex) &&
                                                            highlightedPairRef.current?.pairIndex === pairIndex;
                                                        return (
                                                            <div
                                                                key={`thirdplace-next-${pairIndex}`}
                                                                id={`pair-s${storageStage(thirdPlaceIndex)}-p${pairIndex}`}
                                                                className={classes['game-block']}
                                                                style={{
                                                                    position: 'relative',
                                                                    ...(isThirdNextHighlighted && {
                                                                        outline: '3px solid #ffd700',
                                                                        boxShadow: '0 0 18px rgba(255,215,0,0.55)'
                                                                    })
                                                                }}
                                                            >
                                                                {renderMatchScheduleControl(
                                                                    pair,
                                                                    storageStage(thirdPlaceIndex),
                                                                    pairIndex
                                                                )}
                                                                <div className={classes.knockoutMatchLayout}>
                                                                    <div
                                                                        className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                                    >
                                                                        <PlayerBracket
                                                                            pair={pair}
                                                                            team={'team1'}
                                                                            pairIndex={pairIndex}
                                                                            hasTruthyPlayers={hasTruthyPlayers}
                                                                            stageIndex={storageStage(thirdPlaceIndex)}
                                                                            setPlayoffPairs={setPlayoffPairs}
                                                                            handleCastleChange={handleCastleChange}
                                                                            handleScoreChange={handleScoreChange}
                                                                            handleBlur={handleBlur}
                                                                            handleRadioChange={handleRadioChange}
                                                                            stage={'Third Place'}
                                                                            teamIndex={1}
                                                                            getWinner={getWinner}
                                                                            clickedRadioButton={clickedRadioButton}
                                                                            playersObj={playersObj}
                                                                            featureTournament={
                                                                                matchRegulationsTournament
                                                                            }
                                                                            sourcePair={
                                                                                bracketPairs[thirdPlaceIndex - 1]?.[
                                                                                    pairIndex * 2
                                                                                ]
                                                                            }
                                                                            sourceIsLoser={true}
                                                                        />
                                                                        <PlayerBracket
                                                                            pair={pair}
                                                                            team={'team2'}
                                                                            pairIndex={pairIndex}
                                                                            hasTruthyPlayers={hasTruthyPlayers}
                                                                            stageIndex={storageStage(thirdPlaceIndex)}
                                                                            setPlayoffPairs={setPlayoffPairs}
                                                                            handleCastleChange={handleCastleChange}
                                                                            handleScoreChange={handleScoreChange}
                                                                            handleBlur={handleBlur}
                                                                            handleRadioChange={handleRadioChange}
                                                                            stage={'Third Place'}
                                                                            teamIndex={2}
                                                                            getWinner={getWinner}
                                                                            isManualScore={isManualScore}
                                                                            clickedRadioButton={clickedRadioButton}
                                                                            playersObj={playersObj}
                                                                            featureTournament={
                                                                                matchRegulationsTournament
                                                                            }
                                                                            sourcePair={
                                                                                bracketPairs[thirdPlaceIndex - 1]?.[
                                                                                    pairIndex * 2 + 1
                                                                                ]
                                                                            }
                                                                            sourceIsLoser={true}
                                                                        />
                                                                    </div>
                                                                    <div className={classes.knockoutMatchActions}>
                                                                        {_renderKnockoutReportButton(
                                                                            pair,
                                                                            storageStage(thirdPlaceIndex),
                                                                            pairIndex
                                                                        )}
                                                                    </div>
                                                                    <div
                                                                        style={{
                                                                            position: 'absolute',
                                                                            bottom: '0.5rem',
                                                                            right: '0.5rem',
                                                                            zIndex: 2
                                                                        }}
                                                                    >
                                                                        {renderShowStatsButton(
                                                                            pair.team1,
                                                                            pair.team2,
                                                                            handleShowStats
                                                                        )}
                                                                    </div>
                                                                    <div
                                                                        style={{
                                                                            position: 'absolute',
                                                                            top: '0.5rem',
                                                                            right: '0.5rem',
                                                                            display: 'inline-flex',
                                                                            alignItems: 'center',
                                                                            gap: '4px',
                                                                            background: 'rgba(0,0,0,0.55)',
                                                                            border: `1px solid ${pair.type === 'bo-5' ? 'rgba(180,80,255,0.7)' : pair.type === 'bo-3' ? 'rgba(255,120,80,0.7)' : 'rgba(255,215,0,0.5)'}`,
                                                                            borderRadius: '4px',
                                                                            padding: '1px 7px',
                                                                            fontSize: '0.65rem',
                                                                            fontWeight: 'bold',
                                                                            color:
                                                                                pair.type === 'bo-5'
                                                                                    ? '#cc88ff'
                                                                                    : pair.type === 'bo-3'
                                                                                      ? '#ff9966'
                                                                                      : '#FFD700',
                                                                            letterSpacing: '1.5px',
                                                                            zIndex: 2,
                                                                            textTransform: 'uppercase'
                                                                        }}
                                                                    >
                                                                        ⚔ {getMatchFormatLabel(pair.type)}
                                                                    </div>
                                                                    {pair.games &&
                                                                        pair.games.some(
                                                                            (g) =>
                                                                                g.castle1 &&
                                                                                g.castle2 &&
                                                                                !g.castleWinner
                                                                        ) && (
                                                                            <span
                                                                                className={classes.liveDot}
                                                                                style={{
                                                                                    position: 'absolute',
                                                                                    top: '0.5rem',
                                                                                    left: '0.5rem',
                                                                                    zIndex: 3
                                                                                }}
                                                                            />
                                                                        )}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                            </div>
                                        ) : (
                                            /* === OTHER STAGES === */
                                            /* Funnel pages: flex: 1 stretches to the real rendered height of the left
                                               column, and percentage tops keep each block centered on its slot.
                                               Stacked pages (right column has more pairs, e.g. WB Final → LB R1):
                                               normal vertically-centered flow, since the left stage doesn't feed it. */
                                            <div
                                                style={
                                                    nextColumnStacked
                                                        ? {
                                                              display: 'flex',
                                                              flexDirection: 'column',
                                                              justifyContent: 'center',
                                                              gap: '0.5rem',
                                                              flex: 1
                                                          }
                                                        : {
                                                              position: 'relative',
                                                              flex: 1,
                                                              minHeight: `${leftColHeight}px`
                                                          }
                                                }
                                            >
                                                {bracketPairs[nextStageIndex]?.map((pair, pairIndex) => {
                                                    const { team1, team2 } = pair;
                                                    const hasTruthyPlayers =
                                                        (team1 && team2 && team1 !== 'TBD') || team2 !== 'TBD';
                                                    return (
                                                        <div
                                                            key={pairIndex}
                                                            className={classes['game-block']}
                                                            style={
                                                                nextColumnStacked
                                                                    ? {
                                                                          position: 'relative',
                                                                          minHeight: `${BLOCK_H}px`,
                                                                          width: '100%',
                                                                          marginBottom: 0,
                                                                          display: 'flex',
                                                                          flexDirection: 'column',
                                                                          justifyContent: 'center'
                                                                      }
                                                                    : {
                                                                          position: 'absolute',
                                                                          top: `${getSvgRightY(pairIndex)}%`,
                                                                          transform: 'translateY(-50%)',
                                                                          left: 0,
                                                                          right: 0,
                                                                          width: '100%',
                                                                          minHeight: `${BLOCK_H}px`,
                                                                          marginBottom: 0,
                                                                          display: 'flex',
                                                                          flexDirection: 'column',
                                                                          justifyContent: 'center'
                                                                      }
                                                            }
                                                        >
                                                            {renderMatchScheduleControl(
                                                                pair,
                                                                storageStage(nextStageIndex),
                                                                pairIndex
                                                            )}
                                                            <div
                                                                style={{
                                                                    position: 'absolute',
                                                                    top: '0.5rem',
                                                                    right: '0.5rem',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center',
                                                                    gap: '4px',
                                                                    background: 'rgba(0,0,0,0.55)',
                                                                    border: `1px solid ${pair.type === 'bo-5' ? 'rgba(180,80,255,0.7)' : pair.type === 'bo-3' ? 'rgba(255,120,80,0.7)' : 'rgba(255,215,0,0.5)'}`,
                                                                    borderRadius: '4px',
                                                                    padding: '1px 7px',
                                                                    fontSize: '0.65rem',
                                                                    fontWeight: 'bold',
                                                                    color:
                                                                        pair.type === 'bo-5'
                                                                            ? '#cc88ff'
                                                                            : pair.type === 'bo-3'
                                                                              ? '#ff9966'
                                                                              : '#FFD700',
                                                                    letterSpacing: '1.5px',
                                                                    zIndex: 2,
                                                                    textTransform: 'uppercase'
                                                                }}
                                                            >
                                                                ⚔ {getMatchFormatLabel(pair.type)}
                                                            </div>
                                                            {pair.games &&
                                                                pair.games.some(
                                                                    (g) => g.castle1 && g.castle2 && !g.castleWinner
                                                                ) && (
                                                                    <span
                                                                        className={classes.liveDot}
                                                                        style={{
                                                                            position: 'absolute',
                                                                            top: '0.5rem',
                                                                            left: '0.5rem',
                                                                            zIndex: 3
                                                                        }}
                                                                    />
                                                                )}
                                                            <div
                                                                style={{
                                                                    position: 'absolute',
                                                                    bottom: '0.5rem',
                                                                    right: '0.5rem',
                                                                    zIndex: 2
                                                                }}
                                                            >
                                                                {renderShowStatsButton(
                                                                    pair.team1,
                                                                    pair.team2,
                                                                    handleShowStats
                                                                )}
                                                            </div>
                                                            <div className={classes.knockoutMatchLayout}>
                                                                <div
                                                                    className={`${classes.knockoutPlayersStack} knockout-players-stack`}
                                                                >
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team1'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(nextStageIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={nextDisplayStage}
                                                                        teamIndex={1}
                                                                        getWinner={getWinner}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[stageIndex]?.[pairIndex * 2]
                                                                        }
                                                                    />
                                                                    <PlayerBracket
                                                                        pair={pair}
                                                                        team={'team2'}
                                                                        pairIndex={pairIndex}
                                                                        hasTruthyPlayers={hasTruthyPlayers}
                                                                        stageIndex={storageStage(nextStageIndex)}
                                                                        setPlayoffPairs={setPlayoffPairs}
                                                                        handleCastleChange={handleCastleChange}
                                                                        handleScoreChange={handleScoreChange}
                                                                        handleBlur={handleBlur}
                                                                        handleRadioChange={handleRadioChange}
                                                                        stage={nextDisplayStage}
                                                                        teamIndex={2}
                                                                        getWinner={getWinner}
                                                                        isManualScore={isManualScore}
                                                                        clickedRadioButton={clickedRadioButton}
                                                                        playersObj={playersObj}
                                                                        featureTournament={matchRegulationsTournament}
                                                                        sourcePair={
                                                                            bracketPairs[stageIndex]?.[
                                                                                pairIndex * 2 + 1
                                                                            ]
                                                                        }
                                                                    />
                                                                </div>
                                                                <div className={classes.knockoutMatchActions}>
                                                                    {_renderKnockoutReportButton(
                                                                        pair,
                                                                        storageStage(nextStageIndex),
                                                                        pairIndex
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })()
            )}

            {/* Stats Popup - Single instance for all games */}
            {showStats && stats && <StatsPopup stats={stats} loading={statsLoading} onClose={handleCloseStats} />}

            {/* Report Game Modal */}
            {canShowReportModal && (
                <ReportGameModal
                    pair={selectedReportPair}
                    pairId={selectedPairId}
                    tournamentId={tournamentId}
                    onClose={handleCloseReportModal}
                    onSubmit={handleSubmitGameReport}
                    playoffPairs={playoffPairs}
                    initialGameId={selectedInitialGameId}
                    strictCastlePick={strictCastlePick}
                    matchRegulationsTournament={matchRegulationsTournament}
                />
            )}
        </div>
    );
};

const handleBlur = (stageName, pairIndex, setPlayoffPairs) => {
    const stageMappings = {
        'Quarter-final': 0,
        'Semi-final': 1,
        'Third Place': 2,
        Final: 3
        // Add more stages and their numerical values as needed
    };

    // Map the stage name to a numerical stage value
    const stage = stageMappings[stageName]; // Convert to lowercase for case-insensitive matching

    if (stage === undefined) {
        // Handle the case where an invalid stage name is provided
        console.error(`Invalid stage name: ${stageName}`);
        return;
    }

    setPlayoffPairs((prevPairs) => {
        const updatedPairs = [...prevPairs];
        const pair = updatedPairs[stage][pairIndex];

        console.log('pair', pair);

        if (
            (pair.score1 && pair.score2 && `${pair.score1}-${pair.score2}` === '2-0') ||
            `${pair.score1}-${pair.score2}` === '0-2' ||
            +pair.score1 + +pair.score2 === 3
        ) {
            // if (+pair.score1 + +pair.score2 === 3) {
            pair.totalGames = +pair.score1 + +pair.score2;
            // }
        } else {
            if (pair.score1 && pair.score2) {
                console.log('score', `${pair.score1}-${pair.score2}` === '0-2');
            }
        }

        console.log('updatedPairs', updatedPairs);
        return updatedPairs;
    });
};

function handleCastleChange(stageIndex, pairIndex, teamIndex, castleName, setPlayoffPairs, totalGames, index) {
    setPlayoffPairs((prevPairs) => {
        const updatedPairs = [...prevPairs];
        const pair = updatedPairs[stageIndex][pairIndex];

        if (totalGames.length > 1) {
            pair.games = pair.games ? pair.games : totalGames;

            if (teamIndex === 1) {
                pair.games[index].castle1 = castleName;
                // pair.castle1 = castleName;
            } else if (teamIndex === 2) {
                pair.games[index].castle2 = castleName;
                // pair.castle2 = castleName;
            }

            if (pair.games[index].castle2 && pair.games[index].castle1 && !pair.games[index].castleWinner) {
                pair.games[index].gameStatus = 'In Progress';
            }
        } else {
            if (teamIndex === 1) {
                // pair.castle1 = castleName;
                pair.games[index].castle1 = castleName;
            } else if (teamIndex === 2) {
                pair.games[index].castle2 = castleName;
                // pair.castle2 = castleName;
            }

            if (pair.games[index].castle2 && pair.games[index].castle1 && !pair.games[index].castleWinner) {
                pair.gameStatus = 'In Progress';
            }
        }

        return updatedPairs;
    });
}

function handleRadioChange(gameId, teamIndex, value, setPlayoffPairs, stageIndex, pairIndex, getWinner) {
    setPlayoffPairs((prevPairs) => {
        const updatedPairs = [...prevPairs];
        const pair = updatedPairs[stageIndex][pairIndex];
        const game = pair.games[gameId];
        const radioButton1 = document.getElementById(`radio-${stageIndex}-${pairIndex}-${game.gameId}-${1}`);
        const radioButton2 = document.getElementById(`radio-${stageIndex}-${pairIndex}-${game.gameId}-${2}`);
        const radioButtonValue1 = radioButton1.checked;
        const radioButtonValue2 = radioButton2.checked;

        //TODO: check if game.gameWinner set correclty

        // Update the checked attribute for the clicked radio button only
        const radioButtons = document.querySelectorAll(`input[name="radio-${stageIndex}-${pairIndex}-${gameId}"]`);

        radioButtons.forEach((radioButton) => {
            if (radioButton.id === `radio-${stageIndex}-${pairIndex}-${gameId}-${teamIndex}`) {
                clickedRadioButton = radioButton ? radioButton.id : undefined;
            }
            if (radioButton.id === `radio-${stageIndex}-${pairIndex}-${gameId}-${teamIndex}`) {
                radioButton.checked = true;
            } else {
                radioButton.checked = false;
            }
        });

        if (game.gameStatus !== 'Processed') {
            if (teamIndex === 1 && value === 'on' && game.castle1) {
                game.castleWinner = game.castle1;
                game.gameWinner = pair.team1;
                pair.score1 = pair.score1 + 1;

                if (
                    pair.score2 > 0 &&
                    (radioButtonValue1 || radioButtonValue2) &&
                    (pair.games.length === 1 || !game.gameWinner)
                ) {
                    pair.score2 = pair.score2 - 1;
                }
                game.gameStatus = 'Finished';
            } else {
                if (teamIndex === 2 && value === 'on' && game.castle2) {
                    game.castleWinner = game.castle2;
                    game.gameWinner = pair.team2;
                    pair.score2 = pair.score2 + 1;

                    if (
                        pair.score1 > 0 &&
                        (radioButtonValue1 || radioButtonValue2) &&
                        (pair.games.length === 1 || !game.gameWinner)
                    ) {
                        pair.score1 = pair.score1 - 1;
                    }
                    game.gameStatus = 'Finished';
                }
            }
            // console.log('game.gameWinner', game.gameWinner);
            if (
                (pair.score1 + pair.score2 >= 2 && `${pair.score1}-${pair.score2}` !== '1-1') ||
                pair.games.length === 1
            ) {
                getWinner(pair);
            }
        }

        // console.log('updatedPairs', updatedPairs);
        return updatedPairs;
    });
}

export const renderPlayerList = (players, options = null) => {
    const safePlayers = players && typeof players === 'object' ? players : {};
    const kickOptions =
        options?.rosterManagement != null || options?.maxPlayers != null ? (options?.kickOptions ?? null) : options;

    Object.values(safePlayers).forEach((player) => {
        if (player?.name && !uniquePlayerNames.includes(player.name)) {
            uniquePlayerNames.push(player.name);
        }
    });

    return (
        <TournamentRosterList
            players={safePlayers}
            maxPlayers={options?.maxPlayers}
            kickOptions={kickOptions}
            rosterManagement={options?.rosterManagement}
            matcherinoUrl={options?.matcherinoUrl}
            tournament={options?.tournament}
        />
    );
};

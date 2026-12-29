import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { authFetch } from '../../api/authFetch';
import {
    consumeEntitlementForTournament,
    fetchUserEntitlements,
    getTournamentCreationEntitlementState,
    tournamentConfigToEntitlementConfig
} from '../../api/hostEntitlements';
import {
    canSelectKickOffMaxPlayers,
    canSelectTournamentTypeBaseline,
    getBaselineTierForTournamentType,
    getPassBalances,
    getRequiredTierForTournamentConfig,
    canAssignTournamentSeason,
    canUseSeasonCupPoints,
    hasActiveProSubscription,
    hasHostTierAccess,
    HOST_PLAN_BADGE_LABELS,
    HOST_PLAN_TIER_IDS
} from '../../config/hostPlans';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Modal from '../Modal/Modal';
import classes from './ModalAddTournament.module.css';
import {
    isKickOffCreateSize,
    KICK_OFF_SIZES,
    shuffleArray,
    setStageLabels
} from '../../components/tournaments/tournament_api';
import {
    createDoubleElimPlayoffPairs,
    DOUBLE_ELIM_SIZES,
    getDoubleElimStageLabels,
    isDoubleElimSize
} from '../../components/tournaments/homm3/loserBracketUtils';
import AuthContext from '../../store/auth-context';
import { getFirebaseUid } from '../../api/authFetch';
import { normalizeMatcherinoUrl } from '../../utils/matcherino';
import { DRAW_MODES, createIdleDrawState } from '../../utils/liveDraw';
import {
    showmatchSeriesToPlayoffGamesValue,
    TOURNAMENT_TYPE_SHOWMATCH,
    normalizeShowmatchSeries
} from '../../utils/tournamentFormats';
import { addCreatorToTournament } from '../../api/tournamentRegistration';
import { createSeason, fetchSeasons } from '../../api/seasons';
import { nextAvailableSeasonId, suggestSeasonName } from '../../utils/seasonData';
import { SEASON_POINTS_PRESETS } from '../../utils/seasonCupPoints';
import {
    CS_SWISS_SIZES,
    isCsSwissSize,
    MIN_CS_SWISS_PLAYERS,
    MIN_SWISS_PLAYERS
} from '../../components/tournaments/homm3/swissUtils';
import {
    CHAMPIONS_LEAGUE_GROUP_SIZE,
    CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP,
    CHAMPIONS_LEAGUE_SIZES,
    CHAMPIONS_LEAGUE_TWO_GROUP_SIZES,
    CHAMPIONS_LEAGUE_TWO_GROUP_TYPE,
    isChampionsLeagueSize,
    isChampionsLeagueTwoGroupSize
} from '../../components/tournaments/homm3/championsLeagueUtils';
import { fromDatetimeLocalValue } from '../../components/tournaments/homm3/matchScheduleUtils';
import TournamentFormatPreview from './TournamentFormatPreview';
import { normalizeTournamentMinRating } from '../../utils/tournamentMinRating';
import { useHostPlanModal } from '../../context/host-plan-modal-context';
import { createHomm3TournamentViaFunction, shouldUseServerTournamentCreate } from '../../api/createHomm3Tournament';
import { PLATFORM_CUP_MODES, PLATFORM_CUP_MODE_LABELS } from '../../utils/platformCup';
import { HOTA_TEMPLATE_PRESET_IDS } from '../../constants/hotaPresets';
import {
    applyHotaTemplatePreset,
    listHotaTemplatePresetOptions,
    resolveHotaTemplatePresetId,
    hotaRulesFormUsesMatchRegulations,
    hotaRulesToTournamentPayload
} from '../../utils/hotaTemplatePresets';

const MIN_TOURNAMENT_PLAYERS = 2;

const EMPTY_HOTA_RULES = applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.CUSTOM);

const PlanBadge = ({ tier, className = '' }) => {
    if (!tier || tier === HOST_PLAN_TIER_IDS.FREE || !HOST_PLAN_BADGE_LABELS[tier]) {
        return null;
    }

    const tierClass =
        tier === HOST_PLAN_TIER_IDS.STANDARD_10
            ? classes.planBadge_standard
            : tier === HOST_PLAN_TIER_IDS.ALL_ACCESS_20
              ? classes.planBadge_allAccess
              : tier === HOST_PLAN_TIER_IDS.PRO_49
                ? classes.planBadge_pro
                : '';

    return (
        <span className={`${classes.planBadge} ${tierClass} ${className}`.trim()}>{HOST_PLAN_BADGE_LABELS[tier]}</span>
    );
};

const getDefaultTournamentDate = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = now.getMinutes();
    const roundedMinutes = minutes < 30 ? '00' : '30';
    return `${year}-${month}-${day}T${hours}:${roundedMinutes}`;
};

const ADD_NEW_SEASON_VALUE = '__add_new_season__';

const Bracket = (props) => {
    const [isSaving, setIsSaving] = useState(false);
    const [date, setDate] = useState(getDefaultTournamentDate);
    const [tournamentName, setTournamentName] = useState('');
    const [maxPlayers, setMaxPlayers] = useState(String(KICK_OFF_SIZES[0]));
    const [tournamentType, setTournamentType] = useState('kick-off');
    const [isPublicTournament, setIsPublicTournament] = useState(true);
    const [isDemoCup, setIsDemoCup] = useState(false);
    const [seasonOptions, setSeasonOptions] = useState([]);
    const [seasonId, setSeasonId] = useState('');
    const [awardsSeasonPoints, setAwardsSeasonPoints] = useState(false);
    const [seasonPointsPreset, setSeasonPointsPreset] = useState(SEASON_POINTS_PRESETS.FAST_CUP_STANDARD);
    const [addingNewSeason, setAddingNewSeason] = useState(false);
    const [newSeasonName, setNewSeasonName] = useState('');
    const [newSeasonSaving, setNewSeasonSaving] = useState(false);
    const [newSeasonError, setNewSeasonError] = useState('');
    const [loserBracket, setLoserBracket] = useState(false);
    const [drawSeedingMode, setDrawSeedingMode] = useState(DRAW_MODES.WHEEL);
    const [strictCastlePick, setStrictCastlePick] = useState(false);
    const [bountyMode, setBountyMode] = useState(false);
    const [teamFormat, setTeamFormat] = useState('1v1');
    const [showmatchSeries, setShowmatchSeries] = useState('bo-3');
    const [templatePreset, setTemplatePreset] = useState(EMPTY_HOTA_RULES.templatePreset);
    const [templateName, setTemplateName] = useState(EMPTY_HOTA_RULES.templateName);
    const [turnTimer, setTurnTimer] = useState(EMPTY_HOTA_RULES.turnTimer);
    const [restartRule, setRestartRule] = useState(EMPTY_HOTA_RULES.restartRule);
    const [rulesSummary, setRulesSummary] = useState(EMPTY_HOTA_RULES.rulesSummary);
    const hotaRulesDefaultedRef = useRef(false);
    const [matcherinoUrl, setMatcherinoUrl] = useState('');
    const [minRating, setMinRating] = useState('');
    const [platformCupMode, setPlatformCupMode] = useState('');
    const authCtx = useContext(AuthContext);
    const { openHostPlanModal } = useHostPlanModal();
    const isSiteAdmin = authCtx.isAdmin === true;
    const [hostEntitlements, setHostEntitlements] = useState(null);
    const [entitlementsLoading, setEntitlementsLoading] = useState(true);
    const firebaseUid = getFirebaseUid();
    const isLeague = tournamentType === 'league';
    const isSwiss = tournamentType === 'swiss';
    const isCsSwiss = tournamentType === 'cs-swiss';
    const isChampionsLeague = tournamentType === 'champions-league';
    const isChampionsLeagueTwoGroup = tournamentType === CHAMPIONS_LEAGUE_TWO_GROUP_TYPE;
    const isAnyChampionsLeague = isChampionsLeague || isChampionsLeagueTwoGroup;
    const isKickOff = tournamentType === 'kick-off';
    const isShowmatch = tournamentType === TOURNAMENT_TYPE_SHOWMATCH;
    const isScheduleFormat = isLeague || isSwiss || isCsSwiss || isAnyChampionsLeague;
    const showFinalAndThirdPlace = isKickOff || isAnyChampionsLeague || isCsSwiss;
    const showKnockoutMatchType = isAnyChampionsLeague || isCsSwiss;
    const showBracketOptions = isKickOff || isAnyChampionsLeague;
    const trimmedMatcherinoUrl = matcherinoUrl.trim();
    const normalizedMatcherinoUrl = trimmedMatcherinoUrl ? normalizeMatcherinoUrl(trimmedMatcherinoUrl) : null;
    const matcherinoUrlInvalid = trimmedMatcherinoUrl !== '' && !normalizedMatcherinoUrl;
    const minPlayersRequired = isShowmatch
        ? 2
        : isCsSwiss
          ? MIN_CS_SWISS_PLAYERS
          : isSwiss
            ? MIN_SWISS_PLAYERS
            : isAnyChampionsLeague
              ? CHAMPIONS_LEAGUE_SIZES[0]
              : MIN_TOURNAMENT_PLAYERS;
    const parsedMaxPlayers = Number(maxPlayers);
    const maxPlayersBelowMin =
        maxPlayers !== '' && Number.isFinite(parsedMaxPlayers) && parsedMaxPlayers < minPlayersRequired;
    const championsLeagueSizeInvalid =
        isAnyChampionsLeague &&
        maxPlayers !== '' &&
        Number.isFinite(parsedMaxPlayers) &&
        !(isChampionsLeagueTwoGroup
            ? isChampionsLeagueTwoGroupSize(parsedMaxPlayers)
            : isChampionsLeagueSize(parsedMaxPlayers));
    const csSwissSizeInvalid =
        isCsSwiss && maxPlayers !== '' && Number.isFinite(parsedMaxPlayers) && !isCsSwissSize(parsedMaxPlayers);
    const kickOffSizeInvalid =
        isKickOff && maxPlayers !== '' && Number.isFinite(parsedMaxPlayers) && !isKickOffCreateSize(parsedMaxPlayers);
    const isMaxPlayersValid =
        maxPlayers !== '' &&
        Number.isFinite(parsedMaxPlayers) &&
        parsedMaxPlayers >= minPlayersRequired &&
        (!isKickOff || isKickOffCreateSize(parsedMaxPlayers)) &&
        (!isCsSwiss || isCsSwissSize(parsedMaxPlayers)) &&
        (!isAnyChampionsLeague ||
            (isChampionsLeagueTwoGroup
                ? isChampionsLeagueTwoGroupSize(parsedMaxPlayers)
                : isChampionsLeagueSize(parsedMaxPlayers))) &&
        (!isShowmatch || parsedMaxPlayers === 2);
    const loserBracketSizeInvalid =
        loserBracket && maxPlayers !== '' && Number.isFinite(parsedMaxPlayers) && !isDoubleElimSize(parsedMaxPlayers);
    const parsedMinRatingInput = minRating.trim() === '' ? null : Number(minRating);
    const minRatingInvalid =
        minRating.trim() !== '' && (!Number.isFinite(parsedMinRatingInput) || parsedMinRatingInput < 0);

    const tournamentTypeOptions = [
        { value: 'kick-off', label: 'Kick-off', baselineTier: getBaselineTierForTournamentType('kick-off') },
        {
            value: TOURNAMENT_TYPE_SHOWMATCH,
            label: 'Showmatch (2 players, BO series)',
            baselineTier: getBaselineTierForTournamentType(TOURNAMENT_TYPE_SHOWMATCH)
        },
        { value: 'league', label: 'League (Round-Robin)', baselineTier: getBaselineTierForTournamentType('league') },
        { value: 'swiss', label: 'Swiss System', baselineTier: getBaselineTierForTournamentType('swiss') },
        {
            value: 'cs-swiss',
            label: 'CS Swiss to Playoffs',
            baselineTier: getBaselineTierForTournamentType('cs-swiss')
        },
        {
            value: 'champions-league',
            label: 'Champions League (Groups + Knockout)',
            baselineTier: getBaselineTierForTournamentType('champions-league')
        },
        {
            value: CHAMPIONS_LEAGUE_TWO_GROUP_TYPE,
            label: 'Champions League (Two Group Stages)',
            baselineTier: getBaselineTierForTournamentType(CHAMPIONS_LEAGUE_TWO_GROUP_TYPE)
        }
    ];
    const championsLeaguePlayerOptions = (
        isChampionsLeagueTwoGroup ? CHAMPIONS_LEAGUE_TWO_GROUP_SIZES : CHAMPIONS_LEAGUE_SIZES
    ).map((size) => ({
        value: String(size),
        label: isChampionsLeagueTwoGroup
            ? `${size} players (${size / CHAMPIONS_LEAGUE_GROUP_SIZE}→${size / CHAMPIONS_LEAGUE_GROUP_SIZE / 2} groups, top ${CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP} each stage)`
            : `${size} players (${size / CHAMPIONS_LEAGUE_GROUP_SIZE} groups × ${CHAMPIONS_LEAGUE_GROUP_SIZE}, top ${CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP} advance)`
    }));
    const championsLeagueMaxPlayers =
        maxPlayers !== '' &&
        (isChampionsLeagueTwoGroup
            ? isChampionsLeagueTwoGroupSize(parsedMaxPlayers)
            : isChampionsLeagueSize(parsedMaxPlayers))
            ? String(parsedMaxPlayers)
            : String(isChampionsLeagueTwoGroup ? CHAMPIONS_LEAGUE_TWO_GROUP_SIZES[0] : CHAMPIONS_LEAGUE_SIZES[0]);
    const kickOffMaxPlayers =
        maxPlayers !== '' && isKickOffCreateSize(parsedMaxPlayers)
            ? String(parsedMaxPlayers)
            : String(KICK_OFF_SIZES[0]);
    const kickOffPlayerOptions = KICK_OFF_SIZES.map((size) => ({
        value: String(size),
        label: `${size} players`
    }));
    const previewMaxPlayers = isAnyChampionsLeague
        ? Number(championsLeagueMaxPlayers)
        : isKickOff
          ? Number(kickOffMaxPlayers)
          : Number.isFinite(parsedMaxPlayers) && parsedMaxPlayers >= minPlayersRequired
            ? parsedMaxPlayers
            : null;

    const hotaRulesFormState = useMemo(
        () => ({
            templatePreset,
            templateName,
            turnTimer,
            restartRule,
            rulesSummary
        }),
        [templatePreset, templateName, turnTimer, restartRule, rulesSummary]
    );

    const entitlementConfig = useMemo(
        () =>
            tournamentConfigToEntitlementConfig({
                maxPlayers: previewMaxPlayers ?? parsedMaxPlayers,
                type: tournamentType,
                matcherinoUrl: trimmedMatcherinoUrl,
                loserBracket: isKickOff && loserBracket,
                strictCastlePick,
                minRating,
                ...hotaRulesFormState
            }),
        [
            previewMaxPlayers,
            parsedMaxPlayers,
            tournamentType,
            trimmedMatcherinoUrl,
            isKickOff,
            loserBracket,
            strictCastlePick,
            minRating,
            hotaRulesFormState
        ]
    );

    const requiredPlanTier = useMemo(() => getRequiredTierForTournamentConfig(entitlementConfig), [entitlementConfig]);

    /** Tier badges for Basics only — exclude HotA rules and other advanced toggles. */
    const maxPlayersBadgeTier = useMemo(
        () =>
            getRequiredTierForTournamentConfig(
                tournamentConfigToEntitlementConfig({
                    maxPlayers: previewMaxPlayers ?? parsedMaxPlayers,
                    type: tournamentType,
                    matcherinoUrl: trimmedMatcherinoUrl,
                    loserBracket: isKickOff && loserBracket,
                    strictCastlePick: false,
                    minRating: null
                })
            ),
        [previewMaxPlayers, parsedMaxPlayers, tournamentType, trimmedMatcherinoUrl, isKickOff, loserBracket]
    );

    const tournamentTypeBadgeTier = getBaselineTierForTournamentType(tournamentType);

    const creationEntitlement = useMemo(
        () => getTournamentCreationEntitlementState(hostEntitlements, entitlementConfig, authCtx.isAdmin === true),
        [hostEntitlements, entitlementConfig, authCtx.isAdmin]
    );

    const passBalances = useMemo(() => getPassBalances(hostEntitlements), [hostEntitlements]);
    const hasPro = useMemo(() => hasActiveProSubscription(hostEntitlements), [hostEntitlements]);

    const reloadEntitlements = useCallback(async () => {
        if (!firebaseUid) {
            setHostEntitlements(null);
            setEntitlementsLoading(false);
            return;
        }

        setEntitlementsLoading(true);
        try {
            const data = await fetchUserEntitlements(firebaseUid);
            setHostEntitlements(data);
        } catch (error) {
            console.error('Failed to load host entitlements:', error);
            setHostEntitlements(null);
        } finally {
            setEntitlementsLoading(false);
        }
    }, [firebaseUid]);

    useEffect(() => {
        reloadEntitlements();
    }, [reloadEntitlements]);

    useEffect(() => {
        let cancelled = false;
        fetchSeasons()
            .then((seasons) => {
                if (cancelled) {
                    return;
                }
                setSeasonOptions(seasons);
            })
            .catch(() => {
                if (!cancelled) {
                    setSeasonOptions([]);
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (isDemoCup) {
            setAwardsSeasonPoints(false);
        }
    }, [isDemoCup]);

    const seasonSelectValue = addingNewSeason ? ADD_NEW_SEASON_VALUE : seasonId;

    const handleSeasonSelectChange = (value) => {
        setNewSeasonError('');
        if (value === ADD_NEW_SEASON_VALUE) {
            const nextId = nextAvailableSeasonId(seasonOptions.map((season) => season.id));
            setAddingNewSeason(true);
            setSeasonId('');
            setNewSeasonName(suggestSeasonName(nextId));
            return;
        }
        setAddingNewSeason(false);
        setSeasonId(value);
    };

    const handleCreateNewSeason = async (event) => {
        event.preventDefault();
        if (!isSiteAdmin && !hostPlanUiLocks.canAssignSeasonFeature) {
            handleOpenSeasonFeatureUpgrade();
            return;
        }
        const name = newSeasonName.trim();
        if (!name) {
            setNewSeasonError('Season name is required.');
            return;
        }
        const nextId = nextAvailableSeasonId(seasonOptions.map((season) => season.id));
        setNewSeasonSaving(true);
        setNewSeasonError('');
        try {
            const created = await createSeason({
                seasonId: nextId,
                name,
                createdBy: authCtx.userNickName || null,
                createdByUid: firebaseUid
            });
            setSeasonOptions((prev) => [...prev, created].sort((a, b) => String(a.name).localeCompare(String(b.name))));
            setSeasonId(created.id);
            setAddingNewSeason(false);
            window.dispatchEvent(new Event('konoplay:season-created'));
            authCtx.setNotificationShown(true, `Season “${created.name}” created.`, 'success', 5);
        } catch (error) {
            setNewSeasonError(error.message || 'Could not create the season.');
        } finally {
            setNewSeasonSaving(false);
        }
    };

    const formValidationOk =
        isMaxPlayersValid &&
        tournamentName.trim() !== '' &&
        !matcherinoUrlInvalid &&
        !loserBracketSizeInvalid &&
        !csSwissSizeInvalid &&
        !kickOffSizeInvalid &&
        !championsLeagueSizeInvalid &&
        !minRatingInvalid;

    const canCreateTournament =
        formValidationOk && !entitlementsLoading && (isSiteAdmin || creationEntitlement.allowed);

    const advancedSettingsTier = useMemo(
        () =>
            getRequiredTierForTournamentConfig(
                tournamentConfigToEntitlementConfig({
                    maxPlayers: 8,
                    type: 'kick-off',
                    strictCastlePick: true
                })
            ),
        []
    );

    const hotaMatchRegulationsTier = HOST_PLAN_TIER_IDS.STANDARD_10;
    const seasonFeatureTier = HOST_PLAN_TIER_IDS.ALL_ACCESS_20;
    const seasonCupPointsTier = HOST_PLAN_TIER_IDS.PRO_49;

    const hostPlanUiLocks = useMemo(() => {
        const canUseAllAccess = hasHostTierAccess(hostEntitlements, HOST_PLAN_TIER_IDS.ALL_ACCESS_20, isSiteAdmin);
        const canUseAdvancedSettings = hasHostTierAccess(hostEntitlements, advancedSettingsTier, isSiteAdmin);
        const canUseHotaMatchRegulations = hasHostTierAccess(hostEntitlements, hotaMatchRegulationsTier, isSiteAdmin);
        const canAssignSeasonFeature = canAssignTournamentSeason(hostEntitlements, isSiteAdmin);
        const canUseSeasonCupPointsFeature = canUseSeasonCupPoints(hostEntitlements, isSiteAdmin);

        const isTypeOptionLocked = (type) =>
            !isSiteAdmin && !canSelectTournamentTypeBaseline(hostEntitlements, type, false);

        const isKickOffPlayerCountLocked = (size) =>
            !isSiteAdmin && !canSelectKickOffMaxPlayers(hostEntitlements, size, false);

        return {
            canUseAllAccess,
            canUseAdvancedSettings,
            canUseHotaMatchRegulations,
            canAssignSeasonFeature,
            canUseSeasonCupPointsFeature,
            isTypeOptionLocked,
            isKickOffPlayerCountLocked
        };
    }, [hostEntitlements, isSiteAdmin, advancedSettingsTier, hotaMatchRegulationsTier]);

    const applyHotaRulesToForm = useCallback((applied) => {
        setTemplatePreset(applied.templatePreset);
        setTemplateName(applied.templateName);
        setTurnTimer(applied.turnTimer);
        setRestartRule(applied.restartRule);
        setRulesSummary(applied.rulesSummary);
        setStrictCastlePick(applied.strictCastlePick);
    }, []);

    const matcherinoFeatureTier = HOST_PLAN_TIER_IDS.ALL_ACCESS_20;
    const loserBracketFeatureTier = HOST_PLAN_TIER_IDS.ALL_ACCESS_20;

    const openHostPlanModalForTier = (requiredTier) => {
        const options = { requiredTier, config: entitlementConfig };
        if (typeof props.onOpenUpgradeModal === 'function') {
            props.onOpenUpgradeModal(options);
            return;
        }
        openHostPlanModal(options);
    };

    const handleOpenUpgrade = () => {
        openHostPlanModalForTier(requiredPlanTier);
    };

    const handleOpenHotaUpgrade = () => {
        openHostPlanModalForTier(hotaMatchRegulationsTier);
    };

    const handleOpenSeasonCupPointsUpgrade = () => {
        openHostPlanModalForTier(seasonCupPointsTier);
    };

    const handleOpenSeasonFeatureUpgrade = () => {
        openHostPlanModalForTier(seasonFeatureTier);
    };

    useEffect(() => {
        if (isSiteAdmin || entitlementsLoading) {
            return;
        }

        if (hostPlanUiLocks.isTypeOptionLocked(tournamentType)) {
            setTournamentType('kick-off');
            setMaxPlayers(String(KICK_OFF_SIZES[0]));
        }
    }, [isSiteAdmin, entitlementsLoading, hostPlanUiLocks, tournamentType]);

    useEffect(() => {
        if (isSiteAdmin || entitlementsLoading || !isKickOff) {
            return;
        }

        const count = Number(maxPlayers);
        if (Number.isFinite(count) && hostPlanUiLocks.isKickOffPlayerCountLocked(count)) {
            setMaxPlayers(String(KICK_OFF_SIZES[0]));
        }
    }, [isSiteAdmin, entitlementsLoading, isKickOff, maxPlayers, hostPlanUiLocks]);

    useEffect(() => {
        if (isSiteAdmin || entitlementsLoading) {
            return;
        }
        if (loserBracket && !hostPlanUiLocks.canUseAllAccess) {
            setLoserBracket(false);
        }
        if (strictCastlePick && !hostPlanUiLocks.canUseAdvancedSettings) {
            setStrictCastlePick(false);
        }
        if (trimmedMatcherinoUrl && !hostPlanUiLocks.canUseAllAccess) {
            setMatcherinoUrl('');
        }
        if (!hostPlanUiLocks.canUseHotaMatchRegulations && hotaRulesFormUsesMatchRegulations(hotaRulesFormState)) {
            applyHotaRulesToForm(EMPTY_HOTA_RULES);
            hotaRulesDefaultedRef.current = false;
        }
        if (!hostPlanUiLocks.canUseSeasonCupPointsFeature && awardsSeasonPoints) {
            setAwardsSeasonPoints(false);
        }
        if (!hostPlanUiLocks.canAssignSeasonFeature) {
            if (seasonId) {
                setSeasonId('');
            }
            if (addingNewSeason) {
                setAddingNewSeason(false);
                setNewSeasonError('');
            }
        }
    }, [
        isSiteAdmin,
        entitlementsLoading,
        hostPlanUiLocks,
        loserBracket,
        strictCastlePick,
        trimmedMatcherinoUrl,
        hotaRulesFormState,
        applyHotaRulesToForm,
        awardsSeasonPoints,
        seasonId,
        addingNewSeason
    ]);

    useEffect(() => {
        if (entitlementsLoading) {
            return;
        }
        if (!hostPlanUiLocks.canUseHotaMatchRegulations) {
            return;
        }
        if (hotaRulesDefaultedRef.current) {
            return;
        }
        if (hotaRulesFormUsesMatchRegulations(hotaRulesFormState)) {
            hotaRulesDefaultedRef.current = true;
            return;
        }
        applyHotaRulesToForm(applyHotaTemplatePreset(HOTA_TEMPLATE_PRESET_IDS.JC_CLASSIC));
        hotaRulesDefaultedRef.current = true;
    }, [entitlementsLoading, hostPlanUiLocks.canUseHotaMatchRegulations, hotaRulesFormState, applyHotaRulesToForm]);

    const hotaPresetOptions = useMemo(() => listHotaTemplatePresetOptions(), []);

    const syncTemplatePresetFromFields = (overrides) => {
        setTemplatePreset(
            resolveHotaTemplatePresetId({
                templatePreset,
                templateName,
                turnTimer,
                restartRule,
                strictCastlePick,
                rulesSummary,
                ...overrides
            })
        );
    };

    const handleHotaPresetChange = (event) => {
        const nextPresetId = event.target.value;
        applyHotaRulesToForm(applyHotaTemplatePreset(nextPresetId));
    };

    const handleTournamentTypeChange = (event) => {
        const nextType = event.target.value;
        setTournamentType(nextType);

        if (nextType === 'champions-league' && !isChampionsLeagueSize(parsedMaxPlayers)) {
            setMaxPlayers(String(CHAMPIONS_LEAGUE_SIZES[0]));
        }

        if (nextType === CHAMPIONS_LEAGUE_TWO_GROUP_TYPE && !isChampionsLeagueTwoGroupSize(parsedMaxPlayers)) {
            setMaxPlayers(String(CHAMPIONS_LEAGUE_TWO_GROUP_SIZES[0]));
        }

        if (nextType === 'kick-off' && !isKickOffCreateSize(parsedMaxPlayers)) {
            setMaxPlayers(String(KICK_OFF_SIZES[0]));
        }

        if (nextType === TOURNAMENT_TYPE_SHOWMATCH) {
            setMaxPlayers('2');
            setLoserBracket(false);
        }
    };
    const playoffGameCountOptions = [
        { value: '1', label: 'BO-1 (1 game)' },
        { value: '3', label: 'BO-3 (3 games)' },
        { value: '5', label: 'BO-5 (5 games)' }
    ];
    const leagueGameCountOptions = [
        { value: '1', label: 'BO-1 (1 game per match)' },
        { value: '2', label: 'BO-2 (2 games, draw possible)' },
        { value: '3', label: 'BO-3 (3 games per match)' }
    ];
    const knockoutGameCountOptions = [
        { value: '1', label: 'BO-1 (1 game per match)' },
        { value: '3', label: 'BO-3 (3 games per match)' }
    ];

    const tournamentPlayoffGames = useRef(null);
    const tournamentPlayoffGamesKnockout = useRef(null);
    const tournamentPlayoffGamesFinal = useRef(null);
    const tournamentPlayoffGamesThirdPlace = useRef(null);

    const findPendingFundingTournamentForHost = async () => {
        const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`);
        if (!response.ok) {
            return null;
        }

        const tournaments = await response.json();
        const pendingEntry = Object.entries(tournaments || {}).find(([, tournament]) => {
            if (tournament?.status !== 'Pending funding') {
                return false;
            }
            if (firebaseUid && tournament.createdByUid === firebaseUid) {
                return true;
            }
            return authCtx.userNickName && tournament.createdBy === authCtx.userNickName;
        });

        if (!pendingEntry) {
            return null;
        }

        const [id, tournament] = pendingEntry;
        return { id, ...tournament };
    };

    const handleSave = async () => {
        const name = tournamentName.trim();
        const maxPlayersCount = Number(maxPlayers);

        if (!name) {
            authCtx.setNotificationShown(true, 'Enter a tournament name.', 'warning', 4);
            return;
        }

        if (loserBracket && !isDoubleElimSize(maxPlayersCount)) {
            authCtx.setNotificationShown(
                true,
                `Loser bracket requires ${DOUBLE_ELIM_SIZES.join(', ')} max players.`,
                'warning',
                6
            );
            return;
        }

        if (isAnyChampionsLeague) {
            const sizeValid = isChampionsLeagueTwoGroup
                ? isChampionsLeagueTwoGroupSize(maxPlayersCount)
                : isChampionsLeagueSize(maxPlayersCount);
            const allowedSizes = isChampionsLeagueTwoGroup ? CHAMPIONS_LEAGUE_TWO_GROUP_SIZES : CHAMPIONS_LEAGUE_SIZES;

            if (!sizeValid) {
                authCtx.setNotificationShown(
                    true,
                    `Champions League requires exactly ${allowedSizes.join(', ')} players (${CHAMPIONS_LEAGUE_GROUP_SIZE} per group).`,
                    'warning',
                    6
                );
                return;
            }
        }

        if (isCsSwiss && !isCsSwissSize(maxPlayersCount)) {
            authCtx.setNotificationShown(
                true,
                `CS Swiss supports exactly ${CS_SWISS_SIZES.join(' or ')} players.`,
                'warning',
                6
            );
            return;
        }

        if (isKickOff && !isKickOffCreateSize(maxPlayersCount)) {
            authCtx.setNotificationShown(
                true,
                `Kick-off requires exactly ${KICK_OFF_SIZES.join(', ')} max players.`,
                'warning',
                6
            );
            return;
        }

        if (!Number.isFinite(maxPlayersCount) || maxPlayersCount < minPlayersRequired) {
            authCtx.setNotificationShown(
                true,
                isCsSwiss
                    ? `CS Swiss tournaments need at least ${MIN_CS_SWISS_PLAYERS} players.`
                    : isSwiss
                      ? `Swiss tournaments need at least ${MIN_SWISS_PLAYERS} players.`
                      : isChampionsLeague
                        ? `Champions League requires ${CHAMPIONS_LEAGUE_SIZES.join(', ')} players.`
                        : 'Max players must be at least 2.',
                'warning',
                5
            );
            return;
        }

        if (matcherinoUrlInvalid) {
            authCtx.setNotificationShown(
                true,
                'Enter a valid Matcherino tournament link (https://matcherino.com/...) or leave the field blank.',
                'warning',
                6
            );
            return;
        }

        const normalizedMinRating = normalizeTournamentMinRating(minRating);
        if (minRating.trim() !== '' && normalizedMinRating === null) {
            authCtx.setNotificationShown(
                true,
                'Minimum rating must be a positive number, or leave the field blank.',
                'warning',
                5
            );
            return;
        }

        const pendingTournament = await findPendingFundingTournamentForHost();
        if (pendingTournament) {
            authCtx.setNotificationShown(
                true,
                `Finish funding or delete "${pendingTournament.name}" before creating another tournament.`,
                'warning',
                8
            );
            return;
        }

        if (
            !isSiteAdmin &&
            !hostPlanUiLocks.canUseHotaMatchRegulations &&
            hotaRulesFormUsesMatchRegulations(hotaRulesFormState)
        ) {
            authCtx.setNotificationShown(
                true,
                `HotA template & rules require ${HOST_PLAN_BADGE_LABELS[hotaMatchRegulationsTier]} or higher.`,
                'warning',
                7
            );
            return;
        }

        if (!isSiteAdmin && !hostPlanUiLocks.canAssignSeasonFeature && seasonId.trim()) {
            authCtx.setNotificationShown(
                true,
                `Seasons require ${HOST_PLAN_BADGE_LABELS[seasonFeatureTier]} or a site admin.`,
                'warning',
                7
            );
            return;
        }

        if (!isSiteAdmin && !hostPlanUiLocks.canUseSeasonCupPointsFeature && awardsSeasonPoints) {
            authCtx.setNotificationShown(
                true,
                `Season cup points require ${HOST_PLAN_BADGE_LABELS[seasonCupPointsTier]} or a site admin.`,
                'warning',
                7
            );
            return;
        }

        const saveEntitlementConfig = tournamentConfigToEntitlementConfig({
            maxPlayers: isShowmatch ? 2 : maxPlayersCount,
            type: tournamentType,
            matcherinoUrl: normalizedMatcherinoUrl || '',
            loserBracket: isKickOff && loserBracket,
            strictCastlePick,
            bountyMode,
            teamFormat,
            minRating: normalizedMinRating,
            ...hotaRulesFormState
        });

        const creationGate = getTournamentCreationEntitlementState(
            hostEntitlements,
            saveEntitlementConfig,
            authCtx.isAdmin === true
        );

        if (!authCtx.isAdmin && !creationGate.allowed) {
            authCtx.setNotificationShown(
                true,
                creationGate.reason || 'A tournament management pass is required for this setup.',
                'warning',
                7
            );
            return;
        }

        const resolvedMaxPlayers = isShowmatch ? 2 : maxPlayersCount;
        const resolvedPlayoffGames = isShowmatch
            ? showmatchSeriesToPlayoffGamesValue(showmatchSeries)
            : tournamentPlayoffGames.current.value;

        const objTournament = {
            name,
            type: tournamentType,
            maxPlayers: resolvedMaxPlayers,
            prizeType: 'community',
            totalPrizeUsd: 0,
            communityFundingUsd: 0,
            matcherinoUrl: normalizedMatcherinoUrl || '',
            pricePull: {
                '1st Place': 0,
                '2nd Place': 0,
                '3rd Place': 0
            },
            date: fromDatetimeLocalValue(date),
            tournamentPlayoffGames: resolvedPlayoffGames,
            showmatchSeries: isShowmatch ? normalizeShowmatchSeries(showmatchSeries) : null,
            tournamentPlayoffGamesKnockout:
                isAnyChampionsLeague || isCsSwiss ? tournamentPlayoffGamesKnockout.current.value : null,
            tournamentPlayoffGamesFinal: showFinalAndThirdPlace
                ? tournamentPlayoffGamesFinal.current.value
                : tournamentPlayoffGames.current.value,
            tournamentPlayoffGamesThirdPlace:
                showFinalAndThirdPlace && !(isKickOff && loserBracket)
                    ? tournamentPlayoffGamesThirdPlace.current.value
                    : tournamentPlayoffGames.current.value,
            randomBracket:
                isShowmatch || isLeague || isSwiss
                    ? false
                    : showBracketOptions && drawSeedingMode !== DRAW_MODES.MANUAL,
            drawMode:
                isLeague || isSwiss || drawSeedingMode === DRAW_MODES.MANUAL
                    ? null
                    : isKickOff && drawSeedingMode === DRAW_MODES.MARBLES
                      ? DRAW_MODES.MARBLES
                      : DRAW_MODES.WHEEL,
            loserBracket: isKickOff && loserBracket,
            strictCastlePick,
            bountyMode: bountyMode === true,
            teamFormat: teamFormat === '2v2' ? '2v2' : '1v1',
            swissMode: isCsSwiss ? 'cs-to-playoffs' : isSwiss ? 'fixed-rounds' : null,
            swissWinTarget: isCsSwiss ? 3 : null,
            swissLossLimit: isCsSwiss ? 3 : null,
            swissPhase: isCsSwiss ? 'swiss' : null,
            championsLeaguePhase: isChampionsLeagueTwoGroup ? 'group1' : isChampionsLeague ? 'group' : null,
            groupSize: isAnyChampionsLeague ? CHAMPIONS_LEAGUE_GROUP_SIZE : null,
            qualifiersPerGroup: isAnyChampionsLeague ? CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP : null,
            isPublic: isPublicTournament,
            createdBy: authCtx.userNickName || null,
            createdByUid: getFirebaseUid(),
            status: isPublicTournament ? 'Registration Started' : 'Draft',
            players: {},
            winners: {
                '1st place': 'TBD',
                '2nd place': 'TBD',
                '3rd place': 'TBD'
            },
            hostPlanTier: creationGate.hostPlanTier
        };

        const normalizedPlatformCupMode = platformCupMode.trim();
        if (normalizedPlatformCupMode && Object.values(PLATFORM_CUP_MODES).includes(normalizedPlatformCupMode)) {
            objTournament.platformCupMode = normalizedPlatformCupMode;
        }

        if (normalizedMinRating) {
            objTournament.minRating = normalizedMinRating;
        }

        if (isSiteAdmin && isDemoCup) {
            objTournament.isDemoCup = true;
        }

        const trimmedSeasonId = seasonId.trim();
        if (trimmedSeasonId && (isSiteAdmin || hostPlanUiLocks.canAssignSeasonFeature)) {
            objTournament.seasonId = trimmedSeasonId;
        }
        const seasonPointsEnabled =
            !isDemoCup && (isSiteAdmin || hostPlanUiLocks.canUseSeasonCupPointsFeature) && awardsSeasonPoints;
        objTournament.awardsSeasonPoints = seasonPointsEnabled;
        objTournament.seasonPointsPreset = seasonPointsEnabled
            ? seasonPointsPreset
            : SEASON_POINTS_PRESETS.FAST_CUP_STANDARD;

        if (isSiteAdmin || hostPlanUiLocks.canUseHotaMatchRegulations) {
            Object.assign(
                objTournament,
                hotaRulesToTournamentPayload({
                    templatePreset,
                    templateName,
                    turnTimer,
                    restartRule,
                    strictCastlePick,
                    rulesSummary
                })
            );
        }

        if (objTournament.randomBracket && objTournament.drawMode) {
            objTournament.drawState = createIdleDrawState(objTournament.drawMode);
        }

        if (showBracketOptions && drawSeedingMode !== DRAW_MODES.MANUAL && (isKickOff || isAnyChampionsLeague)) {
            objTournament.bracket = {};
            if (loserBracket) {
                const playOffPairs = createDoubleElimPlayoffPairs(
                    objTournament.tournamentPlayoffGames,
                    objTournament.tournamentPlayoffGamesFinal,
                    null,
                    objTournament.maxPlayers
                );
                objTournament.bracket.playoffPairs = playOffPairs;
                objTournament.stageLabels = getDoubleElimStageLabels(objTournament.maxPlayers);
            } else {
                const playOffPairs = shuffleArray(
                    null,
                    objTournament.tournamentPlayoffGames,
                    objTournament.tournamentPlayoffGamesFinal,
                    objTournament.tournamentPlayoffGamesThirdPlace,
                    null,
                    objTournament.maxPlayers
                );
                objTournament.bracket.playoffPairs = playOffPairs;
                objTournament.stageLabels = setStageLabels(objTournament.maxPlayers);
            }
        }

        setIsSaving(true);

        try {
            let tournamentId = null;

            if (shouldUseServerTournamentCreate()) {
                const created = await createHomm3TournamentViaFunction(objTournament);
                tournamentId = created?.tournamentId;
                if (!tournamentId) {
                    throw new Error('Tournament create response missing id.');
                }
                await reloadEntitlements();
            } else {
                const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3.json`, {
                    method: 'POST',
                    body: JSON.stringify(objTournament),
                    headers: {
                        'Content-Type': 'application/json'
                    }
                });

                if (!response.ok) {
                    throw new Error('Tournament save failed');
                }

                const created = await response.json();
                tournamentId = created.name;

                const entitlementResult = await consumeEntitlementForTournament(
                    firebaseUid,
                    saveEntitlementConfig,
                    authCtx.isAdmin === true
                );

                if (!entitlementResult.ok) {
                    if (tournamentId) {
                        try {
                            await authFetch(
                                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${encodeURIComponent(tournamentId)}.json`,
                                { method: 'DELETE' }
                            );
                        } catch (rollbackError) {
                            console.error('Could not roll back tournament after pass debit failure:', rollbackError);
                        }
                    }
                    authCtx.setNotificationShown(
                        true,
                        entitlementResult.reason ||
                            'Could not apply tournament management entitlements. The tournament was not created.',
                        'error',
                        8
                    );
                    await reloadEntitlements();
                    return;
                }
            }

            if (!isPublicTournament && tournamentId && authCtx.userNickName) {
                try {
                    await addCreatorToTournament(tournamentId, authCtx.userNickName);
                } catch (registerError) {
                    console.error('Could not auto-register tournament creator:', registerError);
                }
            }

            if (isPublicTournament && tournamentId && authCtx.userNickName) {
                try {
                    await addCreatorToTournament(tournamentId, authCtx.userNickName);
                } catch (registerError) {
                    console.error('Could not auto-register tournament creator:', registerError);
                }
                authCtx.setNotificationShown(
                    true,
                    `Tournament "${name}" created — registration is open.`,
                    'success',
                    6
                );
                props.onClose();
                window.location.href = `/tournaments/homm3/${tournamentId}?status=registration`;
                return;
            }

            authCtx.setNotificationShown(true, `Tournament "${name}" created.`, 'success', 5);

            props.onClose();
            window.location.href = '/tournaments/homm3';
        } catch (error) {
            console.error('Error creating tournament:', error);
            authCtx.setNotificationShown(true, 'Failed to create tournament.', 'error', 6);
        } finally {
            setIsSaving(false);
        }
    };

    const hotaFormLocked = !entitlementsLoading && !isSiteAdmin && !hostPlanUiLocks.canUseHotaMatchRegulations;
    const seasonFeatureLocked = !entitlementsLoading && !isSiteAdmin && !hostPlanUiLocks.canAssignSeasonFeature;
    const seasonCupPointsLocked = !entitlementsLoading && !isSiteAdmin && !hostPlanUiLocks.canUseSeasonCupPointsFeature;

    return (
        <Modal onClick={props.onClose} addTournament={props.addTournament}>
            <div className={classes.shell} onClick={(event) => event.stopPropagation()}>
                <header className={classes.header}>
                    <div className={classes.headerRow}>
                        <h2 className={classes.title}>Add tournament</h2>
                        {!authCtx.isAdmin ? (
                            <button
                                type="button"
                                className={classes.hostPlansBtn}
                                onClick={() => openHostPlanModal({ requiredTier: requiredPlanTier })}
                            >
                                Host plans / passes
                            </button>
                        ) : null}
                    </div>
                    <p className={classes.subtitle}>
                        KonoPlay hosts free tournament brackets and stats. Optional prize pools use Matcherino — link a
                        bounty page when you want crowdfunded prizes; new registrations then join the waitlist until you
                        confirm players.
                    </p>
                </header>

                <div className={classes.body}>
                    {entitlementsLoading ? (
                        <p className={classes.loading}>Loading your tournament management passes…</p>
                    ) : (
                        <p className={classes.balanceBanner}>
                            {authCtx.isAdmin ? (
                                <>Admin — all host tools unlocked for this cup.</>
                            ) : hasPro ? (
                                <>
                                    <strong>Pro $49/mo</strong> organizer subscription active — unlimited tournaments at
                                    this configuration level.
                                </>
                            ) : (
                                <>
                                    Passes: <strong>{passBalances.standard_10}× $10 Standard</strong>
                                    {' · '}
                                    <strong>{passBalances.all_access_20}× $20 All-Access</strong>
                                </>
                            )}
                            {!authCtx.isAdmin && !hasPro && requiredPlanTier !== HOST_PLAN_TIER_IDS.FREE ? (
                                <>
                                    {' '}
                                    — this setup needs <strong>{HOST_PLAN_BADGE_LABELS[requiredPlanTier]}</strong> or
                                    Pro.
                                </>
                            ) : null}
                        </p>
                    )}

                    {!authCtx.isAdmin && formValidationOk && !creationEntitlement.allowed && !entitlementsLoading ? (
                        <p className={classes.exceededBanner}>
                            <strong>Tournament management access needed.</strong>{' '}
                            {creationEntitlement.reason ||
                                'Purchase a pass or Pro subscription to host this configuration.'}
                        </p>
                    ) : null}

                    <section className={classes.section}>
                        <h3 className={classes.sectionTitle}>Basics</h3>
                        <div className={classes.grid}>
                            <div className={`${classes.field} ${classes.fieldWide}`}>
                                <label className={classes.label} htmlFor="tournamentName">
                                    Tournament name
                                </label>
                                <input
                                    id="tournamentName"
                                    className={classes.input}
                                    value={tournamentName}
                                    onChange={(event) => setTournamentName(event.target.value)}
                                    placeholder="e.g. June Kick-off Cup"
                                />
                            </div>
                            <div className={classes.field}>
                                <div className={classes.labelRow}>
                                    <label className={classes.label} htmlFor="tournamentType">
                                        Type
                                    </label>
                                    <PlanBadge tier={tournamentTypeBadgeTier} />
                                </div>
                                <select
                                    id="tournamentType"
                                    className={classes.select}
                                    value={tournamentType}
                                    onChange={handleTournamentTypeChange}
                                >
                                    {tournamentTypeOptions.map((option) => {
                                        const locked = hostPlanUiLocks.isTypeOptionLocked(option.value);
                                        return (
                                            <option key={option.value} value={option.value} disabled={locked}>
                                                {option.label}
                                                {option.baselineTier !== HOST_PLAN_TIER_IDS.FREE
                                                    ? ` — ${HOST_PLAN_BADGE_LABELS[option.baselineTier]}`
                                                    : ''}
                                                {locked ? ' (pass required)' : ''}
                                            </option>
                                        );
                                    })}
                                </select>
                                {isShowmatch && (
                                    <div className={classes.field}>
                                        <label className={classes.label} htmlFor="showmatchSeries">
                                            Showmatch series
                                        </label>
                                        <select
                                            id="showmatchSeries"
                                            className={classes.select}
                                            value={showmatchSeries}
                                            onChange={(event) => setShowmatchSeries(event.target.value)}
                                        >
                                            <option value="bo-1">BO1</option>
                                            <option value="bo-3">BO3</option>
                                            <option value="bo-5">BO5</option>
                                        </select>
                                        <p className={classes.fieldHint}>
                                            Two-player showmatch — a single head-to-head series without a full bracket
                                            tree.
                                        </p>
                                    </div>
                                )}
                                {isSwiss && (
                                    <p className={classes.fieldHint}>
                                        Minimum {MIN_SWISS_PLAYERS} players. Pairings follow standings each round
                                        (typically log₂ of player count rounds).
                                    </p>
                                )}
                                {isCsSwiss && (
                                    <p className={classes.fieldHint}>
                                        Supports {CS_SWISS_SIZES.join(' or ')} players. Players qualify at 3 wins or are
                                        eliminated at 3 losses, then qualifiers enter playoffs.
                                    </p>
                                )}
                                {isAnyChampionsLeague && (
                                    <p className={classes.fieldHint}>
                                        {isChampionsLeagueTwoGroup
                                            ? `Two group stages (UCL 2000–01 style): groups of ${CHAMPIONS_LEAGUE_GROUP_SIZE}, top ${CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP} advance twice before knockouts. Requires ${CHAMPIONS_LEAGUE_TWO_GROUP_SIZES.join(' or ')} players.`
                                            : `Groups of ${CHAMPIONS_LEAGUE_GROUP_SIZE}, top ${CHAMPIONS_LEAGUE_QUALIFIERS_PER_GROUP} advance. Requires exactly ${CHAMPIONS_LEAGUE_SIZES.join(', ')} players.`}
                                    </p>
                                )}
                            </div>
                            <div className={classes.field}>
                                <label className={classes.label} htmlFor="tournamentDate">
                                    Planned start (optional)
                                </label>
                                <input
                                    type="datetime-local"
                                    id="tournamentDate"
                                    className={classes.input}
                                    value={date}
                                    onChange={(e) => setDate(e.target.value)}
                                    step={1800}
                                />
                            </div>
                            <div className={classes.playersPreviewRow}>
                                <div className={classes.field}>
                                    <div className={classes.labelRow}>
                                        <label className={classes.label} htmlFor="tournamentPlayers">
                                            Max players
                                        </label>
                                        <PlanBadge tier={maxPlayersBadgeTier} />
                                    </div>
                                    {isAnyChampionsLeague ? (
                                        <select
                                            id="tournamentPlayers"
                                            className={classes.select}
                                            value={championsLeagueMaxPlayers}
                                            onChange={(event) => setMaxPlayers(event.target.value)}
                                        >
                                            {championsLeaguePlayerOptions.map((option) => (
                                                <option key={option.value} value={option.value}>
                                                    {option.label}
                                                </option>
                                            ))}
                                        </select>
                                    ) : isKickOff ? (
                                        <select
                                            id="tournamentPlayers"
                                            className={classes.select}
                                            value={kickOffMaxPlayers}
                                            onChange={(event) => setMaxPlayers(event.target.value)}
                                        >
                                            {kickOffPlayerOptions.map((option) => {
                                                const locked = hostPlanUiLocks.isKickOffPlayerCountLocked(
                                                    Number(option.value)
                                                );
                                                return (
                                                    <option key={option.value} value={option.value} disabled={locked}>
                                                        {option.label}
                                                        {locked ? ' — pass required' : ''}
                                                    </option>
                                                );
                                            })}
                                        </select>
                                    ) : (
                                        <input
                                            id="tournamentPlayers"
                                            className={`${classes.input} ${maxPlayersBelowMin ? classes.inputError : ''}`}
                                            type="number"
                                            min={minPlayersRequired}
                                            value={maxPlayers}
                                            onChange={(event) => setMaxPlayers(event.target.value)}
                                        />
                                    )}
                                    {isSwiss && (
                                        <p className={classes.fieldHint}>
                                            Swiss requires at least {MIN_SWISS_PLAYERS} registered players to start.
                                        </p>
                                    )}
                                    {isCsSwiss && (
                                        <p className={classes.fieldHint}>
                                            CS Swiss requires exactly {CS_SWISS_SIZES.join(' or ')} registered players.
                                        </p>
                                    )}
                                    {isKickOff && (
                                        <p className={classes.fieldHint}>
                                            Kick-off supports exactly {KICK_OFF_SIZES.join(', ')} players for a balanced
                                            bracket.
                                        </p>
                                    )}
                                    {isAnyChampionsLeague && (
                                        <p className={classes.fieldHint}>
                                            Must register exactly {championsLeagueMaxPlayers} players — no more, no
                                            less.
                                        </p>
                                    )}
                                    {!isAnyChampionsLeague && maxPlayersBelowMin && (
                                        <p className={classes.fieldError}>
                                            {isCsSwiss
                                                ? `CS Swiss tournaments need at least ${MIN_CS_SWISS_PLAYERS} max players.`
                                                : isSwiss
                                                  ? `Swiss tournaments need at least ${MIN_SWISS_PLAYERS} max players.`
                                                  : 'Max players must be at least 2.'}
                                        </p>
                                    )}
                                    {csSwissSizeInvalid && (
                                        <p className={classes.fieldError}>
                                            CS Swiss supports exactly {CS_SWISS_SIZES.join(' or ')} players.
                                        </p>
                                    )}
                                </div>
                                <div className={classes.field}>
                                    <span className={classes.label}>Bracket preview</span>
                                    <TournamentFormatPreview
                                        type={tournamentType}
                                        maxPlayers={previewMaxPlayers}
                                        loserBracket={isKickOff && loserBracket}
                                    />
                                </div>
                            </div>
                            <div className={`${classes.field} ${classes.fieldWide}`}>
                                <div className={classes.labelRow}>
                                    <label className={classes.label} htmlFor="tournamentSeasonId">
                                        Season
                                    </label>
                                    <PlanBadge tier={seasonFeatureTier} />
                                </div>
                                {entitlementsLoading ? (
                                    <p className={classes.fieldHint}>Checking your tournament passes…</p>
                                ) : seasonFeatureLocked ? (
                                    <div className={classes.planStopPanel}>
                                        <p className={classes.planStopBanner} role="status">
                                            <strong>All-Access feature.</strong> Grouping cups under a season for Road
                                            to Championship requires{' '}
                                            <strong>{HOST_PLAN_BADGE_LABELS[seasonFeatureTier]}</strong> (or Pro / site
                                            admin).
                                        </p>
                                        <button
                                            type="button"
                                            className={classes.upgradeBtn}
                                            onClick={handleOpenSeasonFeatureUpgrade}
                                        >
                                            View passes
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                <select
                                    id="tournamentSeasonId"
                                    className={classes.select}
                                    value={seasonSelectValue}
                                    onChange={(event) => handleSeasonSelectChange(event.target.value)}
                                >
                                    <option value={ADD_NEW_SEASON_VALUE}>Add new season</option>
                                    <option value="">No season</option>
                                    {seasonOptions.map((season) => (
                                        <option key={season.id} value={season.id}>
                                            {season.name}
                                        </option>
                                    ))}
                                </select>
                                <p className={classes.fieldHint}>
                                    Optional. Finished cups in a season feed Road to Championship standings.
                                </p>
                                    </>
                                )}
                                {!seasonFeatureLocked && addingNewSeason ? (
                                    <form className={classes.newSeasonForm} onSubmit={handleCreateNewSeason}>
                                        <label className={classes.label} htmlFor="newSeasonName">
                                            New season name
                                        </label>
                                        <input
                                            id="newSeasonName"
                                            className={classes.input}
                                            value={newSeasonName}
                                            onChange={(event) => setNewSeasonName(event.target.value)}
                                            placeholder="e.g. 2026 Season 2"
                                            autoComplete="off"
                                            required
                                        />
                                        <div className={classes.newSeasonActions}>
                                            <button
                                                type="submit"
                                                className={classes.secondaryBtn}
                                                disabled={newSeasonSaving}
                                            >
                                                {newSeasonSaving ? 'Creating…' : 'Create season'}
                                            </button>
                                            <button
                                                type="button"
                                                className={classes.textBtn}
                                                disabled={newSeasonSaving}
                                                onClick={() => {
                                                    setAddingNewSeason(false);
                                                    setNewSeasonError('');
                                                }}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                        {newSeasonError ? <p className={classes.fieldError}>{newSeasonError}</p> : null}
                                    </form>
                                ) : null}
                            </div>
                        </div>
                    </section>

                    <section className={classes.section} aria-labelledby="hotaRulesSectionTitle">
                        <div className={`${classes.labelRow} ${classes.sectionTitleRow}`}>
                            <h3 className={classes.sectionTitle} id="hotaRulesSectionTitle">
                                HotA template &amp; rules
                            </h3>
                            <PlanBadge tier={hotaMatchRegulationsTier} />
                        </div>
                        {entitlementsLoading ? (
                            <p className={classes.fieldHint}>Checking your tournament passes…</p>
                        ) : hotaFormLocked ? (
                            <div className={classes.planStopPanel}>
                                <p className={classes.planStopBanner} role="status">
                                    <strong>Not included on the free host plan.</strong> Map presets, chess timers,
                                    restart rules, and the public Match regulations card require{' '}
                                    <strong>{HOST_PLAN_BADGE_LABELS[hotaMatchRegulationsTier]}</strong> or higher
                                    (Standard pass, All-Access, or Pro). You can still create kick-off cups without this
                                    section.
                                </p>
                                <button type="button" className={classes.upgradeBtn} onClick={handleOpenHotaUpgrade}>
                                    View host plans / passes
                                </button>
                            </div>
                        ) : (
                            <div className={classes.grid}>
                                <div className={`${classes.field} ${classes.fieldWide}`}>
                                    <label className={classes.label} htmlFor="hotaTemplatePreset">
                                        Template preset
                                    </label>
                                    <select
                                        id="hotaTemplatePreset"
                                        className={classes.select}
                                        value={templatePreset}
                                        onChange={handleHotaPresetChange}
                                    >
                                        {hotaPresetOptions.map((option) => (
                                            <option key={option.id} value={option.id}>
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                    <p className={classes.fieldHint}>
                                        Applies standard Jebus timers, restart notation, and castle rules. Choose Custom
                                        to set everything manually; any tweak after a preset switches to Custom.
                                    </p>
                                </div>
                                <div className={classes.field}>
                                    <label className={classes.label} htmlFor="hotaTemplateName">
                                        Map template name
                                    </label>
                                    <input
                                        id="hotaTemplateName"
                                        className={classes.input}
                                        value={templateName}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setTemplateName(value);
                                            syncTemplatePresetFromFields({ templateName: value });
                                        }}
                                        placeholder="e.g. Jebus Cross"
                                    />
                                </div>
                                <div className={classes.field}>
                                    <label className={classes.label} htmlFor="hotaTurnTimer">
                                        Chess timer (min)
                                    </label>
                                    <input
                                        id="hotaTurnTimer"
                                        className={classes.input}
                                        value={turnTimer}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setTurnTimer(value);
                                            syncTemplatePresetFromFields({ turnTimer: value });
                                        }}
                                        placeholder="12-6-2"
                                    />
                                    <p className={classes.fieldHint}>Whole game, main phase, deathmatch (minutes).</p>
                                </div>
                                <div className={classes.field}>
                                    <label className={classes.label} htmlFor="hotaRestartRule">
                                        Restart rule
                                    </label>
                                    <select
                                        id="hotaRestartRule"
                                        className={classes.select}
                                        value={restartRule}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setRestartRule(value);
                                            syncTemplatePresetFromFields({ restartRule: value });
                                        }}
                                    >
                                        <option value="111">111 — 1-11 (up to ×3)</option>
                                        <option value="112">112 — 1-12 (×1)</option>
                                    </select>
                                </div>
                                <div className={`${classes.field} ${classes.fieldWide}`}>
                                    <label className={classes.label} htmlFor="hotaRulesSummary">
                                        Rules summary (public)
                                    </label>
                                    <textarea
                                        id="hotaRulesSummary"
                                        className={classes.input}
                                        rows={3}
                                        value={rulesSummary}
                                        onChange={(event) => {
                                            const value = event.target.value;
                                            setRulesSummary(value);
                                            syncTemplatePresetFromFields({ rulesSummary: value });
                                        }}
                                        placeholder="Shown on the cup page Match regulations card."
                                    />
                                </div>
                            </div>
                        )}
                    </section>

                    <section className={classes.section}>
                        <h3 className={classes.sectionTitle}>Prizes &amp; format</h3>
                        <div className={classes.grid}>
                            <div className={`${classes.field} ${classes.fieldWide}`}>
                                <div className={classes.labelRow}>
                                    <label className={classes.label} htmlFor="tournamentMatcherinoUrl">
                                        Matcherino prize pool URL (optional)
                                    </label>
                                    <PlanBadge tier={matcherinoFeatureTier} />
                                </div>
                                <input
                                    id="tournamentMatcherinoUrl"
                                    className={`${classes.input} ${matcherinoUrlInvalid ? classes.inputError : ''} ${
                                        !isSiteAdmin && !hostPlanUiLocks.canUseAllAccess ? classes.inputLocked : ''
                                    }`}
                                    type="url"
                                    value={matcherinoUrl}
                                    onChange={(event) => setMatcherinoUrl(event.target.value)}
                                    placeholder="https://matcherino.com/t/..."
                                    autoComplete="off"
                                    disabled={!isSiteAdmin && !hostPlanUiLocks.canUseAllAccess}
                                    title={
                                        !isSiteAdmin && !hostPlanUiLocks.canUseAllAccess
                                            ? 'Matcherino prize pools require an All-Access pass or Pro subscription'
                                            : undefined
                                    }
                                />
                                <p className={classes.fieldHint}>
                                    Optional link to an external Matcherino crowdfunding page. All prize pool
                                    contributions and payouts happen directly on Matcherino. If provided, new player
                                    registrations enter the Waitlist for host confirmation.
                                </p>
                                <a
                                    className={classes.fieldHintLink}
                                    href="https://matcherino.com/create"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Need a prize pool? Create a tournament on Matcherino ↗ and paste its public URL
                                    above.
                                </a>
                            </div>
                            <div className={classes.field}>
                                <label className={classes.label} htmlFor="tournamentPlayoffGames">
                                    {isAnyChampionsLeague
                                        ? 'Group stage match type'
                                        : isCsSwiss
                                          ? 'Swiss match type'
                                          : isScheduleFormat
                                            ? 'Match type'
                                            : 'Playoff games'}
                                </label>
                                <select
                                    id="tournamentPlayoffGames"
                                    className={classes.select}
                                    defaultValue="1"
                                    ref={tournamentPlayoffGames}
                                >
                                    {(isLeague || isAnyChampionsLeague
                                        ? leagueGameCountOptions
                                        : playoffGameCountOptions
                                    ).map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                {isAnyChampionsLeague && (
                                    <p className={classes.fieldHint}>
                                        Group stage only. Knockout rounds use the settings below.
                                    </p>
                                )}
                                {isCsSwiss && (
                                    <p className={classes.fieldHint}>
                                        Swiss phase only. Playoffs use the settings below.
                                    </p>
                                )}
                            </div>
                            <div className={`${classes.field} ${showKnockoutMatchType ? '' : classes.hidden}`}>
                                <label className={classes.label} htmlFor="tournamentPlayoffGamesKnockout">
                                    {isCsSwiss ? 'Playoff match type' : 'Knockout match type'}
                                </label>
                                <select
                                    id="tournamentPlayoffGamesKnockout"
                                    className={classes.select}
                                    defaultValue="1"
                                    ref={tournamentPlayoffGamesKnockout}
                                >
                                    {(isCsSwiss ? playoffGameCountOptions : knockoutGameCountOptions).map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                {isCsSwiss && (
                                    <p className={classes.fieldHint}>
                                        Quarter-finals and semi-finals (before Final / Third Place).
                                    </p>
                                )}
                            </div>
                            <div className={`${classes.field} ${showFinalAndThirdPlace ? '' : classes.hidden}`}>
                                <label className={classes.label} htmlFor="tournamentPlayoffGamesFinal">
                                    {isAnyChampionsLeague || isCsSwiss ? 'Final match type' : 'Final games'}
                                </label>
                                <select
                                    id="tournamentPlayoffGamesFinal"
                                    className={classes.select}
                                    defaultValue="1"
                                    ref={tournamentPlayoffGamesFinal}
                                >
                                    {(isChampionsLeague ? knockoutGameCountOptions : playoffGameCountOptions).map(
                                        (option) => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        )
                                    )}
                                </select>
                            </div>
                            <div
                                className={`${classes.field} ${
                                    showFinalAndThirdPlace && !(isKickOff && loserBracket) ? '' : classes.hidden
                                }`}
                            >
                                <label className={classes.label} htmlFor="tournamentPlayoffGamesThirdPlace">
                                    {isAnyChampionsLeague || isCsSwiss ? 'Third place match type' : 'Third place games'}
                                </label>
                                <select
                                    id="tournamentPlayoffGamesThirdPlace"
                                    className={classes.select}
                                    defaultValue="1"
                                    ref={tournamentPlayoffGamesThirdPlace}
                                >
                                    {(isChampionsLeague ? knockoutGameCountOptions : playoffGameCountOptions).map(
                                        (option) => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        )
                                    )}
                                </select>
                            </div>
                            <div
                                className={`${classes.field} ${isKickOff ? classes.bracketFieldKickoff : ''} ${
                                    showBracketOptions ? '' : classes.hidden
                                }`}
                            >
                                <span className={classes.label}>
                                    {isAnyChampionsLeague ? 'Group draw' : 'Bracket seeding'}
                                </span>
                                <fieldset className={classes.drawModeFieldset}>
                                    <legend className={classes.visuallyHidden}>Draw mode</legend>
                                    <label className={classes.checkLabel}>
                                        <input
                                            type="radio"
                                            name="drawSeedingMode"
                                            checked={drawSeedingMode === DRAW_MODES.MANUAL}
                                            onChange={() => setDrawSeedingMode(DRAW_MODES.MANUAL)}
                                        />
                                        Standard / manual seed
                                    </label>
                                    <label className={classes.checkLabel}>
                                        <input
                                            type="radio"
                                            name="drawSeedingMode"
                                            checked={drawSeedingMode === DRAW_MODES.WHEEL}
                                            onChange={() => setDrawSeedingMode(DRAW_MODES.WHEEL)}
                                        />
                                        {isAnyChampionsLeague
                                            ? 'Live draw — spinning wheel (groups)'
                                            : 'Live draw — spinning wheel'}
                                    </label>
                                    {isKickOff ? (
                                        <label className={classes.checkLabel}>
                                            <input
                                                type="radio"
                                                name="drawSeedingMode"
                                                checked={drawSeedingMode === DRAW_MODES.MARBLES}
                                                onChange={() => setDrawSeedingMode(DRAW_MODES.MARBLES)}
                                            />
                                            Live draw — marble race
                                        </label>
                                    ) : null}
                                </fieldset>
                                {isAnyChampionsLeague && (
                                    <p className={classes.fieldHint}>
                                        Optional. When enabled, the admin draws groups with the wheel before the group
                                        stage. When off, groups are shuffled automatically.
                                    </p>
                                )}
                                {isKickOff && (
                                    <label
                                        className={`${classes.checkLabel} ${
                                            !isSiteAdmin && !hostPlanUiLocks.canUseAllAccess
                                                ? classes.checkLabelLocked
                                                : ''
                                        }`}
                                        htmlFor="loserBracket"
                                    >
                                        <input
                                            type="checkbox"
                                            id="loserBracket"
                                            checked={loserBracket}
                                            onChange={(event) => setLoserBracket(event.target.checked)}
                                            disabled={!isSiteAdmin && !hostPlanUiLocks.canUseAllAccess}
                                        />
                                        Loser bracket (double elimination)
                                        <PlanBadge tier={loserBracketFeatureTier} />
                                    </label>
                                )}
                                {isKickOff && (
                                    <p
                                        className={`${classes.fieldHint} ${classes.bracketHintSlot} ${
                                            loserBracket ? '' : classes.bracketHintHidden
                                        }`}
                                    >
                                        Double elimination for {DOUBLE_ELIM_SIZES.join(', ')} players. Losers get a
                                        second chance via the lower bracket; grand final decides the champion.
                                    </p>
                                )}
                                {loserBracketSizeInvalid && (
                                    <p className={classes.fieldError}>
                                        Loser bracket requires max players: {DOUBLE_ELIM_SIZES.join(', ')}.
                                    </p>
                                )}
                                <label className={classes.checkLabel} htmlFor="bountyMode">
                                    <input
                                        type="checkbox"
                                        id="bountyMode"
                                        checked={bountyMode}
                                        onChange={(event) => setBountyMode(event.target.checked)}
                                    />
                                    Bounty mode (Headhunter)
                                </label>
                                <p className={classes.fieldHint}>
                                    Mark boss targets on the roster after creation. Eliminating a boss shows a bounty
                                    claim in the bracket, Match Center, and Gazette.
                                </p>
                                <div className={classes.labelRow}>
                                    <label className={classes.label} htmlFor="teamFormat">
                                        Team format
                                    </label>
                                </div>
                                <select
                                    id="teamFormat"
                                    className={classes.input}
                                    value={teamFormat}
                                    onChange={(event) => setTeamFormat(event.target.value)}
                                >
                                    <option value="1v1">1v1 (solo)</option>
                                    <option value="2v2">2v2 (doubles teams)</option>
                                </select>
                                <p className={classes.fieldHint}>
                                    2v2 cups register paired teams (team name + partner). Bracket slots show both
                                    nicknames; ELO updates stay on individual 1v1 reports only.
                                </p>
                            </div>
                            <div className={classes.field}>
                                <div className={classes.labelRow}>
                                    <label className={classes.label} htmlFor="tournamentMinRating">
                                        Minimum rating (ELO)
                                    </label>
                                    {minRating.trim() !== '' ? <PlanBadge tier={advancedSettingsTier} /> : null}
                                </div>
                                <input
                                    id="tournamentMinRating"
                                    className={`${classes.input} ${minRatingInvalid ? classes.inputError : ''} ${
                                        !isSiteAdmin && !hostPlanUiLocks.canUseAdvancedSettings
                                            ? classes.inputLocked
                                            : ''
                                    }`}
                                    type="number"
                                    min="0"
                                    step="10"
                                    value={minRating}
                                    onChange={(event) => setMinRating(event.target.value)}
                                    placeholder="Optional, e.g. 500"
                                    disabled={!isSiteAdmin && !hostPlanUiLocks.canUseAdvancedSettings}
                                    title={
                                        !isSiteAdmin && !hostPlanUiLocks.canUseAdvancedSettings
                                            ? `Minimum rating requires ${HOST_PLAN_BADGE_LABELS[advancedSettingsTier]} or higher`
                                            : undefined
                                    }
                                />
                                <p className={classes.fieldHint}>
                                    Optional. Uses HotA Meta ranked ratings (case-insensitive nickname match). Players
                                    below the threshold cannot self-register; unranked nicknames may join the waitlist
                                    on Matcherino cups for host review.
                                </p>
                                {minRatingInvalid ? (
                                    <p className={classes.fieldError}>Enter a non-negative number or leave blank.</p>
                                ) : null}
                            </div>
                            <div className={classes.field}>
                                <span className={classes.label}>Castle picks</span>
                                <label
                                    className={`${classes.checkLabel} ${
                                        !isSiteAdmin && !hostPlanUiLocks.canUseAdvancedSettings
                                            ? classes.checkLabelLocked
                                            : ''
                                    }`}
                                    htmlFor="strictCastlePick"
                                >
                                    <input
                                        type="checkbox"
                                        id="strictCastlePick"
                                        checked={strictCastlePick}
                                        onChange={(event) => {
                                            const value = event.target.checked;
                                            setStrictCastlePick(value);
                                            syncTemplatePresetFromFields({ strictCastlePick: value });
                                        }}
                                        disabled={!isSiteAdmin && !hostPlanUiLocks.canUseAdvancedSettings}
                                    />
                                    Strict castle pick
                                    {strictCastlePick ? <PlanBadge tier={advancedSettingsTier} /> : null}
                                </label>
                                <p className={classes.fieldHint}>
                                    When enabled, admins can open the Available Castles panel in the bracket and players
                                    see castle availability colors while reporting games (11/12 rule).
                                </p>
                            </div>
                            <div className={classes.field}>
                                <label className={classes.label} htmlFor="platformCupMode">
                                    Platform cup (login provider)
                                </label>
                                <select
                                    id="platformCupMode"
                                    className={classes.input}
                                    value={platformCupMode}
                                    onChange={(event) => setPlatformCupMode(event.target.value)}
                                >
                                    <option value="">No platform restriction</option>
                                    <option value={PLATFORM_CUP_MODES.TWITCH_ONLY}>
                                        {PLATFORM_CUP_MODE_LABELS[PLATFORM_CUP_MODES.TWITCH_ONLY]}
                                    </option>
                                    <option value={PLATFORM_CUP_MODES.YOUTUBE_ONLY}>
                                        {PLATFORM_CUP_MODE_LABELS[PLATFORM_CUP_MODES.YOUTUBE_ONLY]}
                                    </option>
                                    <option value={PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE}>
                                        {PLATFORM_CUP_MODE_LABELS[PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE]}
                                    </option>
                                </select>
                                <p className={classes.fieldHint}>
                                    Self-registration checks the Twitch or YouTube account used to sign in (not public
                                    stream links). See Cup rules → Platform cups.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section className={classes.section}>
                        <div className={`${classes.labelRow} ${classes.sectionTitleRow}`}>
                            <h3 className={classes.sectionTitle}>Season cup points</h3>
                            <PlanBadge tier={seasonCupPointsTier} />
                        </div>
                        {entitlementsLoading ? (
                            <p className={classes.fieldHint}>Checking your host plan…</p>
                        ) : seasonCupPointsLocked ? (
                            <div className={classes.planStopPanel}>
                                <p className={classes.planStopBanner} role="status">
                                    <strong>Pro organizer feature.</strong> Points presets and feeding the season
                                    standings ladder require an active{' '}
                                    <strong>{HOST_PLAN_BADGE_LABELS[seasonCupPointsTier]}</strong> subscription (or site
                                    admin). Season grouping under Basics requires{' '}
                                    <strong>{HOST_PLAN_BADGE_LABELS[seasonFeatureTier]}</strong>.
                                </p>
                                <button
                                    type="button"
                                    className={classes.upgradeBtn}
                                    onClick={handleOpenSeasonCupPointsUpgrade}
                                >
                                    View Pro subscription
                                </button>
                            </div>
                        ) : (
                            <div className={classes.fieldGrid}>
                                {!seasonId ? (
                                    <p className={classes.fieldHint}>
                                        Choose a season under Basics to award cup points when this cup finishes.
                                    </p>
                                ) : null}
                                <div className={classes.field}>
                                    <label className={classes.label} htmlFor="seasonPointsPreset">
                                        Points preset
                                    </label>
                                    <select
                                        id="seasonPointsPreset"
                                        value={seasonPointsPreset}
                                        onChange={(event) => setSeasonPointsPreset(event.target.value)}
                                    >
                                        <option value={SEASON_POINTS_PRESETS.FAST_CUP_STANDARD}>
                                            Fast Cup standard (100 / 70 / 45 / 25)
                                        </option>
                                        <option value={SEASON_POINTS_PRESETS.MAJOR_CUP}>
                                            Major cup (2× multiplier)
                                        </option>
                                    </select>
                                </div>
                                <label className={classes.checkLabel} htmlFor="awardsSeasonPoints">
                                    <input
                                        type="checkbox"
                                        id="awardsSeasonPoints"
                                        checked={awardsSeasonPoints && !isDemoCup}
                                        disabled={isDemoCup}
                                        onChange={(event) => setAwardsSeasonPoints(event.target.checked)}
                                    />
                                    Award season cup points when this cup finishes
                                </label>
                            </div>
                        )}
                    </section>

                    <section className={classes.section}>
                        <h3 className={classes.sectionTitle}>Visibility</h3>
                        <div className={classes.visibilityPanel}>
                            <label className={classes.checkLabel} htmlFor="tournamentPublic">
                                <input
                                    type="checkbox"
                                    id="tournamentPublic"
                                    checked={isPublicTournament}
                                    onChange={(event) => setIsPublicTournament(event.target.checked)}
                                />
                                Public tournament
                            </label>
                            <p className={classes.visibilityHint}>
                                {isPublicTournament
                                    ? 'Visible on the site and announced in Telegram @vkgamingplay.'
                                    : 'Private draft — only admins see it; no Telegram announcement.'}
                            </p>
                            {isSiteAdmin ? (
                                <label className={classes.checkLabel} htmlFor="tournamentDemoCup">
                                    <input
                                        type="checkbox"
                                        id="tournamentDemoCup"
                                        checked={isDemoCup}
                                        onChange={(event) => setIsDemoCup(event.target.checked)}
                                    />
                                    Demo cup
                                </label>
                            ) : null}
                            {isSiteAdmin && isDemoCup ? (
                                <p className={classes.visibilityHint}>
                                    Admin fills and adds tag roster names with a <strong>(demo)</strong> suffix so
                                    brackets and smoke tests are easy to spot.
                                </p>
                            ) : null}
                        </div>
                    </section>

                    <div className={classes.actions}>
                        {!authCtx.isAdmin &&
                        formValidationOk &&
                        !creationEntitlement.allowed &&
                        !entitlementsLoading ? (
                            <button
                                type="button"
                                className={classes.upgradeBtn}
                                onClick={handleOpenUpgrade}
                                disabled={isSaving}
                            >
                                {creationEntitlement.upgradeCtaLabel}
                            </button>
                        ) : (
                            <button
                                type="button"
                                className={classes.primaryBtn}
                                onClick={handleSave}
                                disabled={isSaving || !canCreateTournament}
                            >
                                {isSaving ? 'Creating…' : 'Create tournament'}
                            </button>
                        )}
                        <button
                            type="button"
                            className={classes.secondaryBtn}
                            onClick={props.onClose}
                            disabled={isSaving}
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            </div>
        </Modal>
    );
};

export default Bracket;

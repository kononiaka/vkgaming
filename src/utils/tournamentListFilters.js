import { getTournamentPrizePoolBalanceUsd } from './prizePoolData';
import { getTournamentMatcherinoUrl } from './matcherino';
import { getTournamentMinRating } from './tournamentMinRating';
import { isRegistrationOpen } from './tournamentAttendance';
import { isDemoTournament } from './tournamentDemo';
import {
    getEffectiveTournamentStatus,
    getTournamentArchiveYear,
    isActiveOrUpcomingTournament,
    isArchivedTournament,
    isTournamentFinishedStatus
} from './tournamentDisplayStatus';
import { isShowmatchTournament } from './tournamentFormats';
const isChampionsLeagueType = (type) => type === 'champions-league' || type === 'champions-league-2gs';

export const DEFAULT_TOURNAMENT_LIST_FILTERS = {
    searchQuery: '',
    listScope: 'active',
    archiveYear: 'all',
    statusFilter: 'all',
    openSlotsOnly: false,
    entryFilter: 'all',
    prizeFilter: 'any',
    ratingFilter: 'any',
    formatFilter: 'all'
};

const LIST_SCOPE_ALLOWED = new Set(['active', 'archive']);

const STATUS_FILTER_ALLOWED = new Set([
    'all',
    'registration',
    'registrationFinished',
    'started',
    'live',
    'finished',
    'draft'
]);

const ENTRY_FILTER_ALLOWED = new Set(['all', 'free', 'matcherino']);
const PRIZE_FILTER_ALLOWED = new Set(['any', 'gt0', 'gte10', 'gte50']);
const RATING_FILTER_ALLOWED = new Set(['any', 'open', 'min500', 'min700']);
const FORMAT_FILTER_ALLOWED = new Set(['all', 'single', 'double', 'swissLeague', 'showmatch']);

const getTournamentPlayersObject = (tournament) => {
    const players = tournament?.players;
    return players && typeof players === 'object' ? players : {};
};

export const countRegisteredPlayersForListFilter = (tournament) =>
    Object.values(getTournamentPlayersObject(tournament)).filter(
        (player) => player?.name && player.name.trim() !== '' && player.name.trim() !== 'TBD'
    ).length;

export const tournamentHasOpenRegistrationSlots = (tournament) => {
    if (!isRegistrationOpen(tournament?.status)) {
        return false;
    }
    const maxPlayers = Number(tournament?.maxPlayers);
    if (!Number.isFinite(maxPlayers) || maxPlayers <= 0) {
        return false;
    }
    return countRegisteredPlayersForListFilter(tournament) < maxPlayers;
};

export const tournamentHasLiveGames = (tournament) => {
    if (!tournament?.bracket?.playoffPairs) {
        return false;
    }

    return tournament.bracket.playoffPairs.some((stage) =>
        stage.some((pair) => {
            if (pair.games && Array.isArray(pair.games)) {
                return pair.games.some((game) => game.castle1 && game.castle2 && !game.castleWinner);
            }
            return false;
        })
    );
};

export const getTournamentFormatFilterKey = (tournament) => {
    if (isShowmatchTournament(tournament)) {
        return 'showmatch';
    }
    if (tournament?.loserBracket === true) {
        return 'double';
    }
    const type = tournament?.type;
    if (type === 'league' || type === 'swiss' || type === 'cs-swiss' || isChampionsLeagueType(type)) {
        return 'swissLeague';
    }
    return 'single';
};

export const resolveMatcherinoLiveForTournament = (tournament, matcherinoByUrl = {}) => {
    const url = getTournamentMatcherinoUrl(tournament);
    if (!url) {
        return null;
    }
    const live = matcherinoByUrl[url];
    return live?.ok ? live : live || null;
};

export const getTournamentPrizeUsdForListFilter = (tournament, matcherinoByUrl = {}) => {
    const live = resolveMatcherinoLiveForTournament(tournament, matcherinoByUrl);
    return getTournamentPrizePoolBalanceUsd(tournament, live?.ok ? live : null) || 0;
};

/**
 * @param {object} context
 * @param {boolean} [context.isAdmin]
 * @param {string} [context.userNickName]
 * @param {(tournament: object) => boolean} [context.isPublicTournament]
 * @param {(tournament: object, userNickName: string) => boolean} [context.isTournamentCreator]
 */
export const matchesTournamentStatusFilter = (tournament, statusFilter, context = {}) => {
    const { isAdmin = false, userNickName = '', isPublicTournament, isTournamentCreator } = context;
    const effectiveStatus = getEffectiveTournamentStatus(tournament);

    if (!statusFilter || statusFilter === 'all') {
        return true;
    }
    if (statusFilter === 'registration') {
        if (tournament.status === 'Registration' || tournament.status === 'Registration Started') {
            return true;
        }
        return (
            tournament.status === 'Pending funding' &&
            ((isTournamentCreator && isTournamentCreator(tournament, userNickName)) || isAdmin)
        );
    }
    if (statusFilter === 'registrationFinished') {
        return tournament.status === 'Registration finished!';
    }
    if (statusFilter === 'started') {
        return effectiveStatus === 'Started!';
    }
    if (statusFilter === 'finished') {
        return isTournamentFinishedStatus(effectiveStatus);
    }
    if (statusFilter === 'live') {
        return tournamentHasLiveGames(tournament);
    }
    if (statusFilter === 'draft') {
        return isAdmin && isPublicTournament ? !isPublicTournament(tournament) : false;
    }
    return true;
};

const matchesPrizeFilter = (tournament, prizeFilter, matcherinoByUrl) => {
    if (!prizeFilter || prizeFilter === 'any') {
        return true;
    }
    const amount = getTournamentPrizeUsdForListFilter(tournament, matcherinoByUrl);
    if (prizeFilter === 'gt0') {
        return amount > 0;
    }
    if (prizeFilter === 'gte10') {
        return amount >= 10;
    }
    if (prizeFilter === 'gte50') {
        return amount >= 50;
    }
    return true;
};

const matchesRatingFilter = (tournament, ratingFilter) => {
    if (!ratingFilter || ratingFilter === 'any') {
        return true;
    }
    const minRating = getTournamentMinRating(tournament);
    if (ratingFilter === 'open') {
        return minRating == null;
    }
    if (ratingFilter === 'min500') {
        return minRating != null && minRating >= 500;
    }
    if (ratingFilter === 'min700') {
        return minRating != null && minRating >= 700;
    }
    return true;
};

const matchesEntryFilter = (tournament, entryFilter) => {
    if (!entryFilter || entryFilter === 'all') {
        return true;
    }
    const linked = Boolean(getTournamentMatcherinoUrl(tournament));
    if (entryFilter === 'free') {
        return !linked;
    }
    if (entryFilter === 'matcherino') {
        return linked;
    }
    return true;
};

const matchesFormatFilter = (tournament, formatFilter) => {
    if (!formatFilter || formatFilter === 'all') {
        return true;
    }
    return getTournamentFormatFilterKey(tournament) === formatFilter;
};

const matchesListScope = (tournament, listScope, archiveYear) => {
    const scope = listScope || DEFAULT_TOURNAMENT_LIST_FILTERS.listScope;
    if (scope === 'archive') {
        if (!isArchivedTournament(tournament)) {
            return false;
        }
        if (archiveYear && archiveYear !== 'all') {
            const year = getTournamentArchiveYear(tournament);
            return year != null && String(year) === String(archiveYear);
        }
        return true;
    }
    return isActiveOrUpcomingTournament(tournament);
};

const matchesSearchQuery = (tournament, searchQuery) => {
    const query = String(searchQuery || '')
        .trim()
        .toLowerCase();
    if (!query) {
        return true;
    }
    return String(tournament?.name || '')
        .toLowerCase()
        .includes(query);
};

export const matchesTournamentListFilters = (tournament, filters, matcherinoByUrl = {}, context = {}) => {
    const merged = { ...DEFAULT_TOURNAMENT_LIST_FILTERS, ...(filters || {}) };
    const includeDemo = context.includeDemo !== false;

    if (!includeDemo && isDemoTournament(tournament, tournament?.id)) {
        return false;
    }

    if (!matchesListScope(tournament, merged.listScope, merged.archiveYear)) {
        return false;
    }
    if (!matchesSearchQuery(tournament, merged.searchQuery)) {
        return false;
    }
    if (!matchesTournamentStatusFilter(tournament, merged.statusFilter, context)) {
        return false;
    }
    if (merged.openSlotsOnly && !tournamentHasOpenRegistrationSlots(tournament)) {
        return false;
    }
    if (!matchesEntryFilter(tournament, merged.entryFilter)) {
        return false;
    }
    if (!matchesPrizeFilter(tournament, merged.prizeFilter, matcherinoByUrl)) {
        return false;
    }
    if (!matchesRatingFilter(tournament, merged.ratingFilter)) {
        return false;
    }
    if (!matchesFormatFilter(tournament, merged.formatFilter)) {
        return false;
    }
    return true;
};

export const filterTournaments = (tournaments, filters, matcherinoByUrl = {}, context = {}) =>
    (tournaments || []).filter((tournament) =>
        matchesTournamentListFilters(tournament, filters, matcherinoByUrl, context)
    );

export const hasActiveTournamentListFilters = (filters) => {
    const merged = { ...DEFAULT_TOURNAMENT_LIST_FILTERS, ...(filters || {}) };
    return (
        Boolean(String(merged.searchQuery || '').trim()) ||
        merged.listScope !== DEFAULT_TOURNAMENT_LIST_FILTERS.listScope ||
        merged.archiveYear !== DEFAULT_TOURNAMENT_LIST_FILTERS.archiveYear ||
        merged.statusFilter !== DEFAULT_TOURNAMENT_LIST_FILTERS.statusFilter ||
        merged.openSlotsOnly ||
        merged.entryFilter !== DEFAULT_TOURNAMENT_LIST_FILTERS.entryFilter ||
        merged.prizeFilter !== DEFAULT_TOURNAMENT_LIST_FILTERS.prizeFilter ||
        merged.ratingFilter !== DEFAULT_TOURNAMENT_LIST_FILTERS.ratingFilter ||
        merged.formatFilter !== DEFAULT_TOURNAMENT_LIST_FILTERS.formatFilter
    );
};

export const parseTournamentListFiltersFromSearchParams = (params) => {
    const search = params instanceof URLSearchParams ? params : new URLSearchParams(params || '');

    const statusParam = search.get('status');
    const statusFilter =
        statusParam && STATUS_FILTER_ALLOWED.has(statusParam)
            ? statusParam
            : DEFAULT_TOURNAMENT_LIST_FILTERS.statusFilter;

    const entryParam = search.get('entry');
    const entryFilter =
        entryParam && ENTRY_FILTER_ALLOWED.has(entryParam) ? entryParam : DEFAULT_TOURNAMENT_LIST_FILTERS.entryFilter;

    const prizeParam = search.get('prize');
    const prizeFilter =
        prizeParam && PRIZE_FILTER_ALLOWED.has(prizeParam) ? prizeParam : DEFAULT_TOURNAMENT_LIST_FILTERS.prizeFilter;

    const ratingParam = search.get('rating');
    const ratingFilter =
        ratingParam && RATING_FILTER_ALLOWED.has(ratingParam)
            ? ratingParam
            : DEFAULT_TOURNAMENT_LIST_FILTERS.ratingFilter;

    const formatParam = search.get('format');
    const formatFilter =
        formatParam && FORMAT_FILTER_ALLOWED.has(formatParam)
            ? formatParam
            : DEFAULT_TOURNAMENT_LIST_FILTERS.formatFilter;

    const openSlotsOnly = search.get('slots') === '1' || search.get('slots') === 'true';

    const scopeParam = search.get('scope');
    const listScope =
        scopeParam && LIST_SCOPE_ALLOWED.has(scopeParam) ? scopeParam : DEFAULT_TOURNAMENT_LIST_FILTERS.listScope;

    const archiveYear = search.get('year') || DEFAULT_TOURNAMENT_LIST_FILTERS.archiveYear;

    return {
        searchQuery: search.get('q') || '',
        listScope,
        archiveYear,
        statusFilter,
        openSlotsOnly,
        entryFilter,
        prizeFilter,
        ratingFilter,
        formatFilter
    };
};

export const applyTournamentListFiltersToSearchParams = (params, filters, { sortBy } = {}) => {
    const next = params instanceof URLSearchParams ? new URLSearchParams(params) : new URLSearchParams(params || '');
    const merged = { ...DEFAULT_TOURNAMENT_LIST_FILTERS, ...(filters || {}) };

    const setOrDelete = (key, value, isDefault) => {
        if (isDefault) {
            next.delete(key);
        } else {
            next.set(key, value);
        }
    };

    setOrDelete('q', merged.searchQuery.trim(), !merged.searchQuery.trim());
    setOrDelete('scope', merged.listScope, merged.listScope === DEFAULT_TOURNAMENT_LIST_FILTERS.listScope);
    setOrDelete('year', merged.archiveYear, merged.archiveYear === DEFAULT_TOURNAMENT_LIST_FILTERS.archiveYear);
    setOrDelete('status', merged.statusFilter, merged.statusFilter === DEFAULT_TOURNAMENT_LIST_FILTERS.statusFilter);
    setOrDelete('slots', '1', !merged.openSlotsOnly);
    setOrDelete('entry', merged.entryFilter, merged.entryFilter === DEFAULT_TOURNAMENT_LIST_FILTERS.entryFilter);
    setOrDelete('prize', merged.prizeFilter, merged.prizeFilter === DEFAULT_TOURNAMENT_LIST_FILTERS.prizeFilter);
    setOrDelete('rating', merged.ratingFilter, merged.ratingFilter === DEFAULT_TOURNAMENT_LIST_FILTERS.ratingFilter);
    setOrDelete('format', merged.formatFilter, merged.formatFilter === DEFAULT_TOURNAMENT_LIST_FILTERS.formatFilter);

    if (sortBy && sortBy !== 'date') {
        next.set('sort', sortBy);
    } else {
        next.delete('sort');
    }

    return next;
};

export const parseSortByFromSearchParams = (params) => {
    const search = params instanceof URLSearchParams ? params : new URLSearchParams(params || '');
    const sort = search.get('sort');
    if (sort === 'stars' || sort === 'prizePool') {
        return sort;
    }
    return 'date';
};

export const collectArchiveYears = (tournaments) => {
    const years = new Set();
    (tournaments || []).forEach((tournament) => {
        if (!isArchivedTournament(tournament)) {
            return;
        }
        const year = getTournamentArchiveYear(tournament);
        if (year != null) {
            years.add(year);
        }
    });
    return [...years].sort((a, b) => b - a);
};

export const sortTournamentsForList = (tournaments, sortBy = 'date', matcherinoByUrl = {}) => {
    const list = [...(tournaments || [])];

    if (sortBy === 'stars') {
        return list.sort((a, b) => {
            const starsA = getAverageStarsForSort(a);
            const starsB = getAverageStarsForSort(b);
            if (starsA == null && starsB == null) {
                return compareTournamentsByDate(b, a);
            }
            if (starsA == null) {
                return 1;
            }
            if (starsB == null) {
                return -1;
            }
            return starsB - starsA || compareTournamentsByDate(b, a);
        });
    }

    if (sortBy === 'prizePool') {
        return list.sort((a, b) => {
            const prizeA = getTournamentPrizeUsdForListFilter(a, matcherinoByUrl);
            const prizeB = getTournamentPrizeUsdForListFilter(b, matcherinoByUrl);
            return prizeB - prizeA || compareTournamentsByDate(b, a);
        });
    }

    return list.sort((a, b) => {
        const statusOrder = {
            'Registration Started': 1,
            Registration: 1,
            'Started!': 2,
            'Tournament Finished': 3
        };
        const statusDiff = (statusOrder[a.status] || 999) - (statusOrder[b.status] || 999);
        if (statusDiff !== 0) {
            return statusDiff;
        }
        return compareTournamentsByDate(b, a);
    });
};

const compareTournamentsByDate = (a, b) => new Date(a.date) - new Date(b.date);

const getAverageStarsForSort = (tournament) => {
    const players = Object.values(getTournamentPlayersObject(tournament)).filter(
        (player) => player?.name && player.name.trim() !== '' && player.name.trim() !== 'TBD'
    );
    if (players.length === 0) {
        return null;
    }
    const total = players.reduce((sum, player) => sum + (Number(player.stars) || 0), 0);
    return total / players.length;
};

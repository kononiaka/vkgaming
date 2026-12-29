import {
    countRegisteredPlayersForListFilter,
    filterTournaments,
    getTournamentFormatFilterKey,
    getTournamentPrizeUsdForListFilter,
    hasActiveTournamentListFilters,
    matchesTournamentListFilters,
    parseTournamentListFiltersFromSearchParams,
    sortTournamentsForList,
    tournamentHasOpenRegistrationSlots
} from '../utils/tournamentListFilters';

const baseTournament = {
    id: 'cup-1',
    name: 'Spring Open Cup',
    status: 'Registration Started',
    date: '2026-03-01',
    maxPlayers: 8,
    type: 'kick-off',
    players: {
        a: { name: 'Alice' },
        b: { name: 'Bob' }
    }
};

describe('tournamentListFilters', () => {
    test('filters cup titles case-insensitively', () => {
        const hidden = { ...baseTournament, id: 'cup-2', name: 'Winter Finals' };
        const result = filterTournaments([baseTournament, hidden], { searchQuery: 'spring' });
        expect(result).toHaveLength(1);
        expect(result[0].id).toBe('cup-1');
    });

    test('status filter supports registration open', () => {
        const started = { ...baseTournament, id: 'live', status: 'Started!' };
        const registration = filterTournaments([baseTournament, started], { statusFilter: 'registration' });
        expect(registration.map((row) => row.id)).toEqual(['cup-1']);
    });

    test('list scope hides finished cups from active catalog', () => {
        const finished = { ...baseTournament, id: 'done', status: 'Tournament Finished' };
        const activeOnly = filterTournaments([baseTournament, finished], { listScope: 'active' });
        expect(activeOnly.map((row) => row.id)).toEqual(['cup-1']);
    });

    test('archive scope filters by year', () => {
        const finished = {
            ...baseTournament,
            id: 'done',
            status: 'Tournament Finished',
            date: '2024-06-01'
        };
        const archive2024 = filterTournaments([baseTournament, finished], {
            listScope: 'archive',
            archiveYear: '2024'
        });
        expect(archive2024.map((row) => row.id)).toEqual(['done']);
    });

    test('open slots toggle only keeps registration cups with capacity', () => {
        const full = {
            ...baseTournament,
            id: 'full',
            maxPlayers: 2,
            players: { a: { name: 'A' }, b: { name: 'B' } }
        };
        const result = filterTournaments([baseTournament, full], { openSlotsOnly: true });
        expect(result.map((row) => row.id)).toEqual(['cup-1']);
        expect(tournamentHasOpenRegistrationSlots(full)).toBe(false);
        expect(countRegisteredPlayersForListFilter(full)).toBe(2);
    });

    test('entry filter distinguishes Matcherino-linked cups', () => {
        const linked = {
            ...baseTournament,
            id: 'linked',
            matcherinoUrl: 'https://matcherino.com/tournaments/123'
        };
        const freeOnly = filterTournaments([baseTournament, linked], { entryFilter: 'free' });
        const matcherinoOnly = filterTournaments([baseTournament, linked], { entryFilter: 'matcherino' });
        expect(freeOnly.map((row) => row.id)).toEqual(['cup-1']);
        expect(matcherinoOnly.map((row) => row.id)).toEqual(['linked']);
    });

    test('prize filter uses enriched Matcherino balance and falls back to zero', () => {
        const manual = { ...baseTournament, id: 'manual', communityFundingUsd: 12 };
        const linked = {
            ...baseTournament,
            id: 'linked',
            matcherinoUrl: 'https://matcherino.com/tournaments/55'
        };
        const matcherinoByUrl = {
            'https://matcherino.com/tournaments/55': { ok: true, balanceUsd: 75 }
        };

        expect(getTournamentPrizeUsdForListFilter(baseTournament, {})).toBe(0);
        expect(
            filterTournaments([baseTournament, manual, linked], { prizeFilter: 'gte10' }, matcherinoByUrl).map(
                (row) => row.id
            )
        ).toEqual(['manual', 'linked']);
        expect(
            filterTournaments([manual, linked], { prizeFilter: 'gte50' }, matcherinoByUrl).map((row) => row.id)
        ).toEqual(['linked']);
    });

    test('rating filter respects minimum ELO gates', () => {
        const openCup = { ...baseTournament, id: 'open' };
        const fiveHundred = { ...baseTournament, id: 'r500', minRating: 500 };
        const sevenHundred = { ...baseTournament, id: 'r700', minRating: 700 };

        expect(
            filterTournaments([openCup, fiveHundred, sevenHundred], { ratingFilter: 'open' }).map((row) => row.id)
        ).toEqual(['open']);
        expect(
            filterTournaments([openCup, fiveHundred, sevenHundred], { ratingFilter: 'min500' }).map((row) => row.id)
        ).toEqual(['r500', 'r700']);
        expect(
            filterTournaments([openCup, fiveHundred, sevenHundred], { ratingFilter: 'min700' }).map((row) => row.id)
        ).toEqual(['r700']);
    });

    test('format filter maps bracket types', () => {
        const single = { ...baseTournament, id: 'single' };
        const double = { ...baseTournament, id: 'double', loserBracket: true };
        const swiss = { ...baseTournament, id: 'swiss', type: 'swiss' };

        expect(getTournamentFormatFilterKey(double)).toBe('double');
        expect(getTournamentFormatFilterKey(swiss)).toBe('swissLeague');
        expect(filterTournaments([single, double, swiss], { formatFilter: 'double' }).map((row) => row.id)).toEqual([
            'double'
        ]);
    });

    test('combines multiple filters', () => {
        const match = {
            ...baseTournament,
            name: 'Rated Spring Matcherino',
            matcherinoUrl: 'https://matcherino.com/tournaments/9',
            minRating: 500,
            loserBracket: true
        };
        const matcherinoByUrl = {
            'https://matcherino.com/tournaments/9': { ok: true, balanceUsd: 25 }
        };

        expect(
            matchesTournamentListFilters(
                match,
                {
                    searchQuery: 'spring',
                    statusFilter: 'registration',
                    entryFilter: 'matcherino',
                    prizeFilter: 'gte10',
                    ratingFilter: 'min500',
                    formatFilter: 'double',
                    openSlotsOnly: true
                },
                matcherinoByUrl
            )
        ).toBe(true);
    });

    test('parses non-default URL filters and detects active state', () => {
        const parsed = parseTournamentListFiltersFromSearchParams(
            '?q=open&status=started&slots=1&entry=matcherino&prize=gte50&rating=min700&format=double'
        );
        expect(parsed).toEqual({
            searchQuery: 'open',
            listScope: 'active',
            archiveYear: 'all',
            statusFilter: 'started',
            openSlotsOnly: true,
            entryFilter: 'matcherino',
            prizeFilter: 'gte50',
            ratingFilter: 'min700',
            formatFilter: 'double'
        });
        expect(hasActiveTournamentListFilters(parsed)).toBe(true);
        expect(hasActiveTournamentListFilters({})).toBe(false);
    });

    test('sortTournamentsForList supports prize pool ordering', () => {
        const low = { ...baseTournament, id: 'low', communityFundingUsd: 5 };
        const high = { ...baseTournament, id: 'high', matcherinoUrl: 'https://matcherino.com/tournaments/1' };
        const matcherinoByUrl = { 'https://matcherino.com/tournaments/1': { ok: true, balanceUsd: 100 } };
        const sorted = sortTournamentsForList([low, high], 'prizePool', matcherinoByUrl);
        expect(sorted.map((row) => row.id)).toEqual(['high', 'low']);
    });
});

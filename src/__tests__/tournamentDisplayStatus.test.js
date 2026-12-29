import { getEffectiveTournamentStatus, isArchivedTournament } from '../utils/tournamentDisplayStatus';

describe('tournamentDisplayStatus', () => {
    test('keeps Started! status regardless of age', () => {
        const staleStart = new Date();
        staleStart.setDate(staleStart.getDate() - 60);

        const tournament = {
            status: 'Started!',
            date: staleStart.toISOString()
        };

        expect(getEffectiveTournamentStatus(tournament)).toBe('Started!');
        expect(isArchivedTournament(tournament)).toBe(false);
    });

    test('treats explicit finished statuses as archived', () => {
        const tournament = { status: 'Tournament Finished' };
        expect(isArchivedTournament(tournament)).toBe(true);
    });
});
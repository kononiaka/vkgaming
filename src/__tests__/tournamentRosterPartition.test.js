import {
    PARTICIPANT_STATUS,
    partitionTournamentRosterEntries,
    sortPendingParticipantsByRegisteredAt
} from '../utils/tournamentParticipantStatus';

describe('tournament roster partition', () => {
    test('partitionTournamentRosterEntries splits and sorts pending by registeredAt', () => {
        const players = {
            b: { name: 'Bob', status: PARTICIPANT_STATUS.PENDING, registeredAt: '2026-02-02T10:00:00.000Z' },
            a: { name: 'Alice', status: PARTICIPANT_STATUS.CONFIRMED, registeredAt: '2026-02-01T10:00:00.000Z' },
            c: { name: 'Carol', status: PARTICIPANT_STATUS.PENDING, registeredAt: '2026-02-01T08:00:00.000Z' },
            legacy: { name: 'Dana' }
        };

        const { confirmed, pending } = partitionTournamentRosterEntries(players);
        expect(confirmed.map(([, player]) => player.name)).toEqual(['Alice', 'Dana']);
        expect(pending.map(([, player]) => player.name)).toEqual(['Carol', 'Bob']);
    });

    test('sortPendingParticipantsByRegisteredAt falls back to name', () => {
        const entries = sortPendingParticipantsByRegisteredAt([
            ['2', { name: 'Zed', status: PARTICIPANT_STATUS.PENDING }],
            ['1', { name: 'Amy', status: PARTICIPANT_STATUS.PENDING }]
        ]);
        expect(entries.map(([, player]) => player.name)).toEqual(['Amy', 'Zed']);
    });
});

import { buildTournamentListMetaParts } from '../utils/tournamentListCardMeta';

describe('buildTournamentListMetaParts', () => {
    test('orders status, format, slots, prize', () => {
        const parts = buildTournamentListMetaParts({
            statusLabel: 'Registration',
            tournament: { type: 'kick-off', templatePreset: 'jebus_cross', maxPlayers: 16, players: {} },
            confirmedCount: 4,
            maxPlayers: 16,
            prizeLabel: '$120 pool',
            t: (key) => (key === 'format.solo' ? '1v1' : key)
        });

        expect(parts[0]).toBe('Registration');
        expect(parts).toContain('4/16');
        expect(parts[parts.length - 1]).toBe('$120 pool');
    });
});
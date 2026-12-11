import { PARTICIPANT_STATUS } from '../utils/tournamentParticipantStatus';
import {
    getBracketGenerationPlayerList,
    validateBracketStartRoster
} from '../utils/tournamentBracketRoster';

const mkPlayer = (name, status) => (status ? { name, status } : { name });

describe('tournamentBracketRoster', () => {
    const kickoffTournament = { type: 'kickoff', maxPlayers: 8, loserBracket: false };

    test('getBracketGenerationPlayerList excludes pending waitlist entries', () => {
        const players = {
            a: mkPlayer('Alice', PARTICIPANT_STATUS.CONFIRMED),
            b: mkPlayer('Bob', PARTICIPANT_STATUS.PENDING),
            c: mkPlayer('Carol'),
            d: { name: 'TBD' }
        };
        const list = getBracketGenerationPlayerList(players);
        expect(list.map((p) => p.name).sort()).toEqual(['Alice', 'Carol']);
    });

    test('validateBracketStartRoster counts only confirmed players for knockout size', () => {
        const players = {
            a: mkPlayer('P1', PARTICIPANT_STATUS.CONFIRMED),
            b: mkPlayer('P2', PARTICIPANT_STATUS.CONFIRMED),
            c: mkPlayer('P3', PARTICIPANT_STATUS.CONFIRMED),
            d: mkPlayer('P4', PARTICIPANT_STATUS.CONFIRMED),
            e: mkPlayer('P5', PARTICIPANT_STATUS.CONFIRMED),
            f: mkPlayer('P6', PARTICIPANT_STATUS.CONFIRMED),
            g: mkPlayer('P7', PARTICIPANT_STATUS.CONFIRMED),
            h: mkPlayer('P8', PARTICIPANT_STATUS.CONFIRMED),
            w1: mkPlayer('Wait1', PARTICIPANT_STATUS.PENDING),
            w2: mkPlayer('Wait2', PARTICIPANT_STATUS.PENDING)
        };
        expect(validateBracketStartRoster(kickoffTournament, players)).toEqual({
            valid: true,
            message: ''
        });
    });

    test('validateBracketStartRoster rejects when pending players inflate raw roster but confirmed count is short', () => {
        const players = {
            a: mkPlayer('P1', PARTICIPANT_STATUS.CONFIRMED),
            b: mkPlayer('P2', PARTICIPANT_STATUS.CONFIRMED),
            w1: mkPlayer('Wait1', PARTICIPANT_STATUS.PENDING),
            w2: mkPlayer('Wait2', PARTICIPANT_STATUS.PENDING),
            w3: mkPlayer('Wait3', PARTICIPANT_STATUS.PENDING),
            w4: mkPlayer('Wait4', PARTICIPANT_STATUS.PENDING),
            w5: mkPlayer('Wait5', PARTICIPANT_STATUS.PENDING),
            w6: mkPlayer('Wait6', PARTICIPANT_STATUS.PENDING)
        };
        const result = validateBracketStartRoster(kickoffTournament, players);
        expect(result.valid).toBe(false);
        expect(result.message).toMatch(/exactly 8 confirmed/i);
        expect(result.message).toMatch(/waitlist/i);
    });

    test('validateBracketStartRoster treats legacy entries without status as confirmed', () => {
        const players = Object.fromEntries(
            Array.from({ length: 8 }, (_, i) => [`p${i}`, mkPlayer(`Player${i}`)])
        );
        expect(validateBracketStartRoster(kickoffTournament, players).valid).toBe(true);
    });

    test('validateBracketStartRoster enforces CS Swiss confirmed count', () => {
        const tournament = { type: 'cs-swiss', maxPlayers: 16 };
        const players = Object.fromEntries(
            Array.from({ length: 12 }, (_, i) => [
                `p${i}`,
                mkPlayer(`P${i}`, i < 9 ? PARTICIPANT_STATUS.CONFIRMED : PARTICIPANT_STATUS.PENDING)
            ])
        );
        const result = validateBracketStartRoster(tournament, players);
        expect(result.valid).toBe(false);
        expect(result.message).toMatch(/exactly 8 or 16 confirmed/i);
    });
});
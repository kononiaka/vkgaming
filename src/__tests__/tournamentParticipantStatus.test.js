import {
    PARTICIPANT_STATUS,
    buildParticipantRegistrationFields,
    countConfirmedBracketParticipants,
    countPendingBracketParticipants,
    getConfirmedBracketParticipantsObject,
    getEffectiveParticipantStatus,
    isConfirmedBracketParticipant,
    resolveInitialParticipantStatus,
    tournamentRequiresHostConfirmation
} from '../utils/tournamentParticipantStatus';

describe('tournamentParticipantStatus', () => {
    test('defaults missing status to confirmed for legacy players', () => {
        expect(getEffectiveParticipantStatus({ name: 'Alice' })).toBe(PARTICIPANT_STATUS.CONFIRMED);
        expect(getEffectiveParticipantStatus({ status: PARTICIPANT_STATUS.PENDING })).toBe(PARTICIPANT_STATUS.PENDING);
    });

    test('requires host confirmation when matcherinoUrl is set or flag is true', () => {
        expect(tournamentRequiresHostConfirmation({ matcherinoUrl: 'https://matcherino.com/t/x' })).toBe(true);
        expect(tournamentRequiresHostConfirmation({ requireHostConfirmation: true })).toBe(true);
        expect(tournamentRequiresHostConfirmation({})).toBe(false);
        expect(tournamentRequiresHostConfirmation({ requireHostConfirmation: false })).toBe(false);
    });

    test('self-registration on crowdfunded cups starts pending', () => {
        const tournament = { matcherinoUrl: 'https://matcherino.com/t/x' };
        expect(resolveInitialParticipantStatus(tournament)).toBe(PARTICIPANT_STATUS.PENDING);
    });

    test('free cups and privileged registrations stay confirmed', () => {
        expect(resolveInitialParticipantStatus({})).toBe(PARTICIPANT_STATUS.CONFIRMED);
        expect(
            resolveInitialParticipantStatus(
                { matcherinoUrl: 'https://matcherino.com/t/x' },
                { privilegedRegistration: true }
            )
        ).toBe(PARTICIPANT_STATUS.CONFIRMED);
    });

    test('buildParticipantRegistrationFields includes registeredAt', () => {
        const fields = buildParticipantRegistrationFields({});
        expect(fields.status).toBe(PARTICIPANT_STATUS.CONFIRMED);
        expect(typeof fields.registeredAt).toBe('string');
        expect(Number.isNaN(Date.parse(fields.registeredAt))).toBe(false);
    });

    test('bracket participant helpers filter by effective status', () => {
        const players = {
            confirmed: { name: 'Alice', status: PARTICIPANT_STATUS.CONFIRMED },
            pending: { name: 'Bob', status: PARTICIPANT_STATUS.PENDING },
            legacy: { name: 'Carol' },
            tbd: { name: 'TBD' }
        };
        expect(isConfirmedBracketParticipant(players.confirmed)).toBe(true);
        expect(isConfirmedBracketParticipant(players.legacy)).toBe(true);
        expect(isConfirmedBracketParticipant(players.pending)).toBe(false);
        expect(countConfirmedBracketParticipants(players)).toBe(2);
        expect(countPendingBracketParticipants(players)).toBe(1);
        expect(Object.keys(getConfirmedBracketParticipantsObject(players))).toEqual(['confirmed', 'legacy']);
    });
});

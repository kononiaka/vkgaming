import { pickNextRegistrationCup } from '../utils/matchCenterNextCup';

describe('pickNextRegistrationCup', () => {
    test('picks earliest registration-open public cup', () => {
        const cups = {
            late: {
                name: 'Late',
                status: 'Registration Started',
                isPublic: true,
                date: '2030-06-02T12:00:00.000Z',
                players: {}
            },
            soon: {
                name: 'Soon',
                status: 'Registration',
                isPublic: true,
                date: '2030-06-01T12:00:00.000Z',
                players: { a: { name: 'A' } }
            },
            hidden: {
                name: 'Private',
                status: 'Registration Started',
                isPublic: false,
                date: '2020-01-01T12:00:00.000Z'
            }
        };

        const pick = pickNextRegistrationCup(cups);
        expect(pick.id).toBe('soon');
        expect(pick.tournament.name).toBe('Soon');
    });
});
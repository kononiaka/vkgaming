import { lookForUserId } from '../api/api';

describe('lookForUserId', () => {
    beforeEach(() => {
        global.fetch = jest.fn();
    });

    test('matches nickname case-insensitively', async () => {
        global.fetch.mockResolvedValue({
            json: async () => ({
                uidA: { enteredNickname: 'CondorAwful' }
            })
        });

        await expect(lookForUserId('condorawful')).resolves.toBe('uidA');
        await expect(lookForUserId('CONDORAWFUL')).resolves.toBe('uidA');
    });
});

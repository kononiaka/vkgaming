const { truncateChatMessage } = require('../../functions/twitchChatCore');

describe('twitchChat', () => {
    test('truncateChatMessage respects 500 char Twitch limit', () => {
        const long = 'x'.repeat(600);
        expect(truncateChatMessage(long).length).toBe(500);
        expect(truncateChatMessage('short')).toBe('short');
    });
});
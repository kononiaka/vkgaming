import {
    getPlatformCupRegistrationBlockMessage,
    normalizePlatformCupMode,
    PLATFORM_CUP_MODES
} from '../utils/platformCup';

describe('platformCup', () => {
    test('normalizePlatformCupMode accepts known modes', () => {
        expect(normalizePlatformCupMode({ platformCupMode: PLATFORM_CUP_MODES.TWITCH_ONLY })).toBe(
            PLATFORM_CUP_MODES.TWITCH_ONLY
        );
        expect(normalizePlatformCupMode({ platformCupMode: 'invalid' })).toBe(null);
    });

    test('blocks YouTube user on Twitch-only cup', () => {
        const message = getPlatformCupRegistrationBlockMessage(
            { platformCupMode: PLATFORM_CUP_MODES.TWITCH_ONLY },
            { authProvider: 'youtube' },
            {}
        );
        expect(message).toMatch(/Twitch/i);
    });

    test('allows Twitch user on Twitch vs YouTube cup', () => {
        expect(
            getPlatformCupRegistrationBlockMessage(
                { platformCupMode: PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE },
                { twitchId: '1' },
                {}
            )
        ).toBe(null);
    });

    test('host add bypasses platform cup', () => {
        expect(
            getPlatformCupRegistrationBlockMessage(
                { platformCupMode: PLATFORM_CUP_MODES.TWITCH_ONLY },
                { authProvider: 'youtube' },
                { privilegedRegistration: true }
            )
        ).toBe(null);
    });
});

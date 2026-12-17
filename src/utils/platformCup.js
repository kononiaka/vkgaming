import { resolveAuthProvider } from './authProvider';

export const PLATFORM_CUP_MODES = Object.freeze({
    TWITCH_ONLY: 'twitch_only',
    YOUTUBE_ONLY: 'youtube_only',
    TWITCH_VS_YOUTUBE: 'twitch_vs_youtube'
});

export const PLATFORM_CUP_MODE_LABELS = Object.freeze({
    [PLATFORM_CUP_MODES.TWITCH_ONLY]: 'Twitch only',
    [PLATFORM_CUP_MODES.YOUTUBE_ONLY]: 'YouTube only',
    [PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE]: 'Twitch vs YouTube'
});

/**
 * @param {object|null|undefined} tournament
 * @returns {string|null}
 */
export function normalizePlatformCupMode(tournament) {
    const raw = tournament?.platformCupMode;
    if (raw === null || raw === undefined || raw === '') {
        return null;
    }
    const mode = String(raw).trim();
    if (mode === PLATFORM_CUP_MODES.TWITCH_ONLY) {
        return PLATFORM_CUP_MODES.TWITCH_ONLY;
    }
    if (mode === PLATFORM_CUP_MODES.YOUTUBE_ONLY) {
        return PLATFORM_CUP_MODES.YOUTUBE_ONLY;
    }
    if (mode === PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE) {
        return PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE;
    }
    return null;
}

/**
 * Block message for self-registration, or null if allowed.
 * @param {object} tournament
 * @param {object|null} user — Konoplay user profile row
 * @param {{ privilegedRegistration?: boolean }} [options]
 * @returns {string|null}
 */
export function getPlatformCupRegistrationBlockMessage(tournament, user, options = {}) {
    if (options.privilegedRegistration) {
        return null;
    }

    const mode = normalizePlatformCupMode(tournament);
    if (!mode) {
        return null;
    }

    const provider = resolveAuthProvider(user);
    if (!provider) {
        return 'This cup requires signing in with Twitch or YouTube on Konoplay. Use the login platform that matches this cup (see tournament description and Cup rules).';
    }

    if (mode === PLATFORM_CUP_MODES.TWITCH_ONLY && provider !== 'twitch') {
        return 'This cup is for Twitch sign-in only. Register with your Twitch-linked Konoplay account or ask the organizer.';
    }

    if (mode === PLATFORM_CUP_MODES.YOUTUBE_ONLY && provider !== 'youtube') {
        return 'This cup is for YouTube sign-in only. Register with your YouTube-linked Konoplay account or ask the organizer.';
    }

    if (mode === PLATFORM_CUP_MODES.TWITCH_VS_YOUTUBE) {
        if (provider !== 'twitch' && provider !== 'youtube') {
            return 'This cup is for Twitch and YouTube sign-in only.';
        }
    }

    return null;
}

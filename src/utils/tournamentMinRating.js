import { findHotaLeaderboardEntry, HOTA_RATING_LEADERBOARD_LIMIT } from '../api/hotaMeta';
import { tournamentRequiresHostConfirmation } from './tournamentParticipantStatus';

export { HOTA_RATING_LEADERBOARD_LIMIT };

export const normalizeTournamentMinRating = (raw) => {
    if (raw === null || raw === undefined || raw === '') {
        return null;
    }

    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) {
        return null;
    }

    return Math.floor(value);
};

export const getTournamentMinRating = (tournament) => normalizeTournamentMinRating(tournament?.minRating);

export const formatMinRatingBadgeLabel = (minRating) => `MIN RATING: ${minRating}+`;

export const applyTournamentMinRatingFields = (tournament, minRatingInput) => {
    const next = { ...(tournament || {}) };
    const normalized = normalizeTournamentMinRating(minRatingInput);

    if (normalized) {
        next.minRating = normalized;
    } else {
        delete next.minRating;
    }

    return next;
};

export const resolveLobbyNicknameForRating = (userProfile, fallbackNickname) => {
    const fromProfile = userProfile?.enteredNickname?.trim();
    if (fromProfile) {
        return fromProfile;
    }
    return String(fallbackNickname || '').trim();
};

export const lookupHotaMetaRating = (nickname, leaderboard) => {
    const query = String(nickname || '').trim();
    if (!query) {
        return { status: 'invalid' };
    }

    const entry = findHotaLeaderboardEntry(query, leaderboard);
    if (!entry) {
        return { status: 'not_found', query };
    }

    const rating = Number(entry.current_rating);
    if (!Number.isFinite(rating)) {
        return { status: 'not_found', query };
    }

    return {
        status: 'ok',
        rating,
        username: entry.username
    };
};

export const evaluateTournamentRatingEligibility = (tournament, nickname, leaderboard) => {
    const minRating = getTournamentMinRating(tournament);
    if (!minRating) {
        return { kind: 'no_requirement' };
    }

    const lookup = lookupHotaMetaRating(nickname, leaderboard);
    if (lookup.status !== 'ok') {
        return {
            kind: 'unranked',
            minRating,
            query: lookup.query || nickname
        };
    }

    if (lookup.rating < minRating) {
        return {
            kind: 'below_threshold',
            minRating,
            rating: lookup.rating,
            username: lookup.username
        };
    }

    return {
        kind: 'eligible',
        minRating,
        rating: lookup.rating,
        username: lookup.username
    };
};

export const getSelfRegistrationBlockMessage = (eligibility) => {
    if (!eligibility || eligibility.kind === 'no_requirement' || eligibility.kind === 'eligible') {
        return null;
    }

    if (eligibility.kind === 'below_threshold') {
        return `Requires at least ${eligibility.minRating} rating (your current rating: ${Math.round(eligibility.rating)}).`;
    }

    if (eligibility.kind === 'unranked') {
        return `Your nickname was not found in the current HotA Meta dataset (top ${HOTA_RATING_LEADERBOARD_LIMIT} ranked players). This cup requires at least ${eligibility.minRating} rating.`;
    }

    return null;
};

export const canSelfRegisterWithMinRating = (eligibility, tournament) => {
    if (!eligibility || eligibility.kind === 'no_requirement' || eligibility.kind === 'eligible') {
        return true;
    }

    if (eligibility.kind === 'below_threshold') {
        return false;
    }

    if (eligibility.kind === 'unranked') {
        return tournamentRequiresHostConfirmation(tournament);
    }

    return false;
};

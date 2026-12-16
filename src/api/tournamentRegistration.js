import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch, getFirebaseUid } from './authFetch';
import { fetchLeaderboard, lookForUserId } from './api';
import { getTournamentData } from '../components/tournaments/tournament_api';
import { isRegistrationOpen } from '../utils/tournamentAttendance';
import { resolveCountryCode } from '../utils/country';
import {
    PARTICIPANT_STATUS,
    buildParticipantRegistrationFields,
    countConfirmedBracketParticipants,
    getEffectiveParticipantStatus,
    isNamedTournamentParticipant,
    tournamentRequiresHostConfirmation
} from '../utils/tournamentParticipantStatus';
import { getPlatformCupRegistrationBlockMessage } from '../utils/platformCup';
import {
    buildDoublesTeamRegistrationFields,
    isDoublesTournament
} from '../utils/tournamentDoubles';

export const canLeaveTournament = (tournament) => {
    const status = tournament?.status;
    if (!status || status === 'Started!' || String(status).includes('Finished')) {
        return false;
    }
    return isRegistrationOpen(status);
};

/** Host may assign Headhunter bosses until the cup is Started (includes Registration finished!). */
export const canManageBountyTargets = (tournament) => {
    const status = tournament?.status;
    if (!status || status === 'Started!' || String(status).includes('Finished')) {
        return false;
    }
    return true;
};

export const setTournamentBountyMode = async (tournamentId, enabled) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }
    assertHostCanManageBounty(tournament);

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/bountyMode.json`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(enabled === true)
        }
    );
    if (!response.ok) {
        throw new Error('Could not update bounty mode.');
    }
    return { ok: true };
};

export const updateParticipantBountyFields = async (tournamentId, playerKey, { isBossTarget, bountyLabel }) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }
    assertHostCanManageBounty(tournament);

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    if (!players[playerKey]) {
        throw new Error('Player not found in this tournament.');
    }

    if (isBossTarget === false) {
        await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/isBossTarget.json`,
            { method: 'DELETE' }
        );
        await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/bountyLabel.json`,
            { method: 'DELETE' }
        );
        return { ok: true };
    }

    if (isBossTarget === true) {
        await authFetch(
            `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/isBossTarget.json`,
            {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(true)
            }
        );
    }

    if (bountyLabel !== undefined) {
        const trimmed = String(bountyLabel || '').trim();
        if (trimmed) {
            await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/bountyLabel.json`,
                {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(trimmed)
                }
            );
        } else {
            await authFetch(
                `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/bountyLabel.json`,
                { method: 'DELETE' }
            );
        }
    }

    return { ok: true };
};

const buildPlayerPayload = async (nickname, tournament, registrationOptions = {}) => {
    const normalizedNickname = String(nickname || '').trim();
    if (!normalizedNickname) {
        throw new Error('Nickname is required.');
    }

    const userId = await lookForUserId(normalizedNickname);
    if (!userId) {
        throw new Error(`Player "${normalizedNickname}" was not found.`);
    }

    const userResponse = await authFetch(`${FIREBASE_DATABASE_URL}/users/${userId}.json`);
    const data = await userResponse.json();
    if (!data) {
        throw new Error(`Player "${normalizedNickname}" has invalid profile data.`);
    }

    const platformBlock = getPlatformCupRegistrationBlockMessage(tournament, data, registrationOptions);
    if (platformBlock) {
        throw new Error(platformBlock);
    }

    const lastRating = data.ratings
        ? parseFloat(data.ratings.split(',').pop().trim()).toFixed(2)
        : parseFloat(0).toFixed(2);

    const basePayload = {
        name: data.enteredNickname || normalizedNickname,
        stars: data.stars ?? 0,
        ratings: lastRating,
        placeInLeaderboard: await fetchLeaderboard(data),
        registeredUid: getFirebaseUid() || null,
        siteUserId: userId,
        countryCode: resolveCountryCode(data),
        ...buildParticipantRegistrationFields(tournament, registrationOptions)
    };

    if (isDoublesTournament(tournament)) {
        const teamName = String(registrationOptions.teamName || '').trim();
        const partnerNickname = String(registrationOptions.partnerNickname || '').trim();
        if (!partnerNickname) {
            throw new Error('Enter your partner\'s nickname for 2v2 registration.');
        }
        const partnerId = await lookForUserId(partnerNickname);
        if (!partnerId) {
            throw new Error(`Partner "${partnerNickname}" was not found.`);
        }
        Object.assign(
            basePayload,
            buildDoublesTeamRegistrationFields(
                teamName,
                partnerNickname,
                data.enteredNickname || normalizedNickname
            )
        );
    }

    return {
        payload: basePayload,
        userId
    };
};

export const findRegisteredPlayerKey = (players, { nickname, firebaseUid }) => {
    if (!players || typeof players !== 'object') {
        return null;
    }

    const normalizedNick = String(nickname || '')
        .trim()
        .toLowerCase();

    for (const [key, player] of Object.entries(players)) {
        if (!player || typeof player !== 'object') {
            continue;
        }
        if (firebaseUid && player.registeredUid === firebaseUid) {
            return key;
        }
        if (
            normalizedNick &&
            String(player.name || '')
                .trim()
                .toLowerCase() === normalizedNick
        ) {
            return key;
        }
    }

    return null;
};

export const addCreatorToTournament = async (tournamentId, nickname) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    const existingKey = findRegisteredPlayerKey(players, {
        nickname,
        firebaseUid: getFirebaseUid()
    });
    if (existingKey) {
        return { alreadyRegistered: true };
    }

    const maxPlayers = Number(tournament.maxPlayers);
    const confirmedCount = countConfirmedBracketParticipants(players);
    const usesWaitlist = tournamentRequiresHostConfirmation(tournament);

    if (Number.isFinite(maxPlayers) && confirmedCount >= maxPlayers && !usesWaitlist) {
        throw new Error('Tournament is already full.');
    }

    const { payload } = await buildPlayerPayload(nickname, tournament, { privilegedRegistration: true });

    const response = await authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        throw new Error('Could not add you to the tournament.');
    }

    return { ok: true };
};

export const leaveTournament = async (tournamentId, nickname) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }

    if (!canLeaveTournament(tournament)) {
        throw new Error('You cannot leave this tournament at its current stage.');
    }

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    const playerKey = findRegisteredPlayerKey(players, {
        nickname,
        firebaseUid: getFirebaseUid()
    });

    if (!playerKey) {
        throw new Error('You are not registered for this tournament.');
    }

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}.json`,
        { method: 'DELETE' }
    );

    if (!response.ok) {
        throw new Error('Could not leave the tournament.');
    }

    return { ok: true };
};

const assertHostCanManageRoster = (tournament) => {
    if (!canLeaveTournament(tournament)) {
        throw new Error('The roster can no longer be changed at this tournament stage.');
    }
};

const assertHostCanManageBounty = (tournament) => {
    if (!canManageBountyTargets(tournament)) {
        throw new Error('Bounty targets can no longer be changed after the tournament has started.');
    }
};

export const setParticipantSlotStatus = async (tournamentId, playerKey, status) => {
    if (status !== PARTICIPANT_STATUS.CONFIRMED && status !== PARTICIPANT_STATUS.PENDING) {
        throw new Error('Invalid participant status.');
    }

    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }

    assertHostCanManageRoster(tournament);

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    const player = players[playerKey];
    if (!player || !isNamedTournamentParticipant(player)) {
        throw new Error('Player not found in this tournament.');
    }

    if (status === PARTICIPANT_STATUS.CONFIRMED) {
        const maxPlayers = Number(tournament.maxPlayers);
        const confirmedCount = countConfirmedBracketParticipants(players);
        if (Number.isFinite(maxPlayers) && confirmedCount >= maxPlayers) {
            throw new Error('All confirmed bracket slots are already filled.');
        }
    }

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}/status.json`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(status)
        }
    );

    if (!response.ok) {
        throw new Error('Could not update player slot status.');
    }

    return { ok: true };
};

export const clearPendingParticipants = async (tournamentId) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }

    assertHostCanManageRoster(tournament);

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    const pendingKeys = Object.entries(players)
        .filter(
            ([, player]) =>
                isNamedTournamentParticipant(player) &&
                getEffectiveParticipantStatus(player) === PARTICIPANT_STATUS.PENDING
        )
        .map(([key]) => key);

    if (pendingKeys.length === 0) {
        return { ok: true, removed: 0 };
    }

    await Promise.all(
        pendingKeys.map((playerKey) =>
            authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}.json`, {
                method: 'DELETE'
            }).then((response) => {
                if (!response.ok) {
                    throw new Error('Could not clear unconfirmed players.');
                }
            })
        )
    );

    return { ok: true, removed: pendingKeys.length };
};

export const kickPlayerFromTournament = async (tournamentId, playerKey) => {
    const tournament = await getTournamentData(tournamentId);
    if (!tournament) {
        throw new Error('Tournament not found.');
    }

    if (!canLeaveTournament(tournament)) {
        throw new Error('Players cannot be removed at this tournament stage.');
    }

    const players = tournament.players && typeof tournament.players === 'object' ? tournament.players : {};
    if (!playerKey || !players[playerKey]) {
        throw new Error('Player not found in this tournament.');
    }

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/players/${playerKey}.json`,
        { method: 'DELETE' }
    );

    if (!response.ok) {
        throw new Error('Could not remove the player.');
    }

    return { ok: true };
};

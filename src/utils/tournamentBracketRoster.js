import { isKickOffSize } from '../components/tournaments/tournament_api';
import {
    isChampionsLeagueType,
    validateChampionsLeagueRegistration
} from '../components/tournaments/homm3/championsLeagueUtils';
import { isDoubleElimSize } from '../components/tournaments/homm3/loserBracketUtils';
import {
    CS_SWISS_SIZES,
    isCsSwissSize,
    MIN_CS_SWISS_PLAYERS,
    MIN_SWISS_PLAYERS
} from '../components/tournaments/homm3/swissUtils';
import {
    countConfirmedBracketParticipants,
    countPendingBracketParticipants,
    getConfirmedBracketParticipants
} from './tournamentParticipantStatus';

/** Player list used when generating brackets or starting schedule tournaments. */
export const getBracketGenerationPlayerList = (playersObj) =>
    getConfirmedBracketParticipants(playersObj);

const pendingSuffix = (pendingCount) =>
    pendingCount > 0 ? ` (${pendingCount} still on the waitlist)` : '';

export const validateBracketStartRoster = (tournamentData, playersObj) => {
    const type = tournamentData?.type;
    const maxPlayers = Number(tournamentData?.maxPlayers);
    const confirmedCount = countConfirmedBracketParticipants(playersObj);
    const pendingCount = countPendingBracketParticipants(playersObj);

    if (type === 'league') {
        if (confirmedCount < 2) {
            return {
                valid: false,
                message: `Not enough confirmed players to start the league (minimum 2). Currently confirmed: ${confirmedCount}${pendingSuffix(pendingCount)}.`
            };
        }
        return { valid: true, message: '' };
    }

    if (type === 'swiss') {
        if (confirmedCount < MIN_SWISS_PLAYERS) {
            return {
                valid: false,
                message: `Not enough confirmed players to start Swiss (minimum ${MIN_SWISS_PLAYERS}). Currently confirmed: ${confirmedCount}${pendingSuffix(pendingCount)}.`
            };
        }
        return { valid: true, message: '' };
    }

    if (type === 'cs-swiss') {
        if (confirmedCount < MIN_CS_SWISS_PLAYERS) {
            return {
                valid: false,
                message: `Not enough confirmed players to start CS Swiss (minimum ${MIN_CS_SWISS_PLAYERS}). Currently confirmed: ${confirmedCount}${pendingSuffix(pendingCount)}.`
            };
        }
        if (!isCsSwissSize(confirmedCount)) {
            return {
                valid: false,
                message: `CS Swiss requires exactly ${CS_SWISS_SIZES.join(' or ')} confirmed players. Currently confirmed: ${confirmedCount}${pendingSuffix(pendingCount)}.`
            };
        }
        return { valid: true, message: '' };
    }

    if (isChampionsLeagueType(type)) {
        return validateChampionsLeagueRegistration(confirmedCount, maxPlayers, type);
    }

    const loserBracket = tournamentData?.loserBracket === true;
    if (loserBracket) {
        if (!isDoubleElimSize(maxPlayers)) {
            return {
                valid: false,
                message: 'Double elimination requires a bracket size of 4, 8, 16, or 32 players.'
            };
        }
    } else if (!isKickOffSize(maxPlayers)) {
        return {
            valid: false,
            message: 'Bracket size must be 3, 4, 8, 16, 32, or 64 players.'
        };
    }

    if (confirmedCount !== maxPlayers) {
        return {
            valid: false,
            message: `Bracket start requires exactly ${maxPlayers} confirmed players. Currently confirmed: ${confirmedCount}${pendingSuffix(pendingCount)}.`
        };
    }

    return { valid: true, message: '' };
};
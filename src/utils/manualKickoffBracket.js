import { shuffleArray, setStageLabels, shufflePlayers } from '../components/tournaments/tournament_api';
import {
    createDoubleElimPlayoffPairs,
    getDoubleElimStageLabels
} from '../components/tournaments/homm3/loserBracketUtils';
import { getBracketGenerationPlayerList } from './tournamentBracketRoster';

/**
 * Build a randomized kick-off bracket for standard / manual seed mode
 * (admin can reshuffle before saving).
 */
export function buildManualKickoffBracket(tournamentData, playersObj) {
    if (!tournamentData || !playersObj) {
        return { playoffPairs: [], stageLabels: [] };
    }

    const maxPlayers = tournamentData.maxPlayers;
    const playoffsGames = tournamentData.tournamentPlayoffGames;
    const tournamentPlayoffGamesFinal = tournamentData.tournamentPlayoffGamesFinal;
    const tournamentPlayoffGamesThirdPlace = tournamentData.tournamentPlayoffGamesThirdPlace;

    if (tournamentData.loserBracket === true) {
        const playerList = getBracketGenerationPlayerList(playersObj);
        const shuffled = shufflePlayers(playerList);
        return {
            playoffPairs: createDoubleElimPlayoffPairs(
                playoffsGames || '1',
                tournamentPlayoffGamesFinal || playoffsGames || '1',
                shuffled,
                maxPlayers
            ),
            stageLabels: getDoubleElimStageLabels(maxPlayers)
        };
    }

    return {
        playoffPairs: shuffleArray(
            null,
            playoffsGames,
            tournamentPlayoffGamesFinal,
            tournamentPlayoffGamesThirdPlace,
            playersObj,
            maxPlayers
        ),
        stageLabels: setStageLabels(maxPlayers)
    };
}

export function tournamentUsesManualBracketSeed(tournamentData) {
    if (!tournamentData) {
        return false;
    }
    if (tournamentData.type === 'league' || tournamentData.type === 'swiss' || tournamentData.type === 'cs-swiss') {
        return false;
    }
    return tournamentData.randomBracket === false;
}

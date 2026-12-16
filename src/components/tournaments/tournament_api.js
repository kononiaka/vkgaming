import { FIREBASE_DATABASE_URL } from '../../config/firebase';
import { authFetch } from '../../api/authFetch';
import { isConfirmedBracketParticipant } from '../../utils/tournamentParticipantStatus';
export const shuffleArray = (
    _,
    playoffsGames,
    tournamentPlayoffGamesFinal,
    tournamentPlayoffGamesThirdPlace,
    playersObj,
    maxPlayers
) => {
    //if preparedBracket is true - players won't be set as of now
    let tournamentPlayers = playersObj
        ? Object.values(playersObj).filter(isConfirmedBracketParticipant)
        : null;

    const shuffledArray = tournamentPlayers ? shufflePlayers(tournamentPlayers) : [];
    const remainingPlayers = !tournamentPlayers ? maxPlayers - shuffledArray.length : +tournamentPlayers;

    // Check if there are remaining spots and add players as TBD
    if (remainingPlayers > 0 && !tournamentPlayers) {
        for (let i = 0; i < remainingPlayers; i++) {
            shuffledArray.push('TBD');
        }
    } else {
        for (let i = 0; i < tournamentPlayers; i++) {
            shuffledArray.push('TBD');
        }
    }

    for (let i = shuffledArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledArray[i], shuffledArray[j]] = [shuffledArray[j], shuffledArray[i]];
    }
    let shuffledNames = [...shuffledArray]; // Update the state with the shuffled array

    // setPlayoffPairs([...shuffledArray]);

    let playoffPairsDetermined = createPlayoffPairs(
        playoffsGames,
        tournamentPlayoffGamesFinal,
        tournamentPlayoffGamesThirdPlace,
        shuffledNames,
        playersObj
    );

    return playoffPairsDetermined;
};

export const shufflePlayers = (array) => {
    const shuffledArray = [...array];

    for (let i = shuffledArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledArray[i], shuffledArray[j]] = [shuffledArray[j], shuffledArray[i]];
    }

    return shuffledArray;
};

export async function deleteTournament(tournamentId) {
    return authFetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}.json`, {
        method: 'DELETE'
    });
}

export async function getTournamentData(tournamentId) {
    try {
        const response = await fetch(`${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}.json`);

        if (!response.ok) {
            throw new Error(`Failed to fetch tournament data for ID: ${tournamentId}`);
        }

        const tournamentData = await response.json();

        if (!tournamentData) {
            throw new Error(`No data found for tournament ID: ${tournamentId}`);
        }

        return tournamentData;
    } catch (error) {
        console.error('Error fetching tournament data:', error);
        return null; // Return null in case of an error
    }
}

const createPlayoffPairs = (
    playoffsGames,
    tournamentPlayoffGamesFinal,
    tournamentPlayoffGamesThirdPlace,
    shuffledNames
) => {
    const updatedPairs = [];

    const updatedArray = shuffledNames.map((player) => ({
        name: player.name,
        ratings: player.ratings,
        stars: player.stars
    }));

    let stageLabels = setStageLabels(shuffledNames.length);
    let gamesPerStage = {
        '1/32 Final': 32,
        '1/16 Final': 16,
        '1/8 Final': 8,
        'Quarter-final': 4,
        'Semi-final': 2,
        'Third Place': 1,
        Final: 1
    };

    stageLabels.forEach((stage, index) => {
        const numGames = gamesPerStage[stage];
        const pairs = [];
        let typeOfGame = playoffsGames;
        for (let i = 0; i < numGames; i++) {
            let games = [];
            let team1 = 'TBD';
            let score1 = 0;
            let team2 = 'TBD';
            let score2 = 0;
            let stars1 = null;
            let stars2 = null;
            let ratings1 = 0;
            let ratings2 = 0;

            if (index === 0) {
                team1 = updatedArray[i * 2].name || 'TBD';
                stars1 = updatedArray[i * 2].stars || 'TBD';
                ratings1 = updatedArray[i * 2].ratings || 'TBD';
                team2 = updatedArray[i * 2 + 1].name || 'TBD';
                stars2 = updatedArray[i * 2 + 1].stars || 'TBD';
                ratings2 = updatedArray[i * 2 + 1].ratings || 'TBD';
            } else {
                const prevStagePairs = updatedPairs[index - 1];
                team1 = prevStagePairs[i * 2]?.winner || 'TBD';
                team2 = prevStagePairs[i * 2 + 1]?.winner || 'TBD';
            }
            if (playoffsGames >= 1) {
                //final
                if (index === stageLabels.length - 1) {
                    for (let j = 0; j < tournamentPlayoffGamesFinal - 1; j++) {
                        typeOfGame = tournamentPlayoffGamesFinal;

                        // Add your game properties here
                        games.push({
                            castle1: '',
                            castle2: '',
                            castleWinner: '',
                            gameId: j,
                            gameWinner: '',
                            gameStatus: 'Not Started'
                        });
                    }
                } else if (stage === 'Third Place') {
                    for (let j = 0; j < tournamentPlayoffGamesThirdPlace - 1; j++) {
                        typeOfGame = tournamentPlayoffGamesThirdPlace;

                        // Add your game properties here
                        games.push({
                            castle1: '',
                            castle2: '',
                            castleWinner: '',
                            gameId: j,
                            gameWinner: '',
                            gameStatus: 'Not Started'
                        });
                    }
                } else {
                    for (let j = 0; j < playoffsGames; j++) {
                        // Add your game properties here
                        games.push({
                            castle1: '',
                            castle2: '',
                            castleWinner: '',
                            gameId: j,
                            gameWinner: '',
                            gameStatus: 'Not Started'
                        });
                    }
                }
            }
            pairs.push({
                stage: stageLabels[index],
                team1,
                team2,
                ratings1,
                ratings2,
                stars1,
                stars2,
                score1,
                score2,
                type: `bo-${typeOfGame}`,
                gameStatus: 'Not Started',
                games: games
            });
        }

        updatedPairs.push(pairs);
    });

    return updatedPairs;
};

export const KICK_OFF_SIZES = [4, 8, 16, 32, 64];

export const isKickOffSize = (maxPlayers) => KICK_OFF_SIZES.includes(Number(maxPlayers));

export function setStageLabels(maxPlayers) {
    let labels = [];
    // let gamesPerStageData = {};

    if (+maxPlayers === 4) {
        labels = ['Semi-final', 'Third Place', 'Final'];
    } else if (+maxPlayers === 8) {
        labels = ['Quarter-final', 'Semi-final', 'Third Place', 'Final'];
    } else if (+maxPlayers === 16) {
        labels = ['1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
    } else if (+maxPlayers === 32) {
        labels = ['1/16 Final', '1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
    } else if (+maxPlayers === 64) {
        labels = ['1/32 Final', '1/16 Final', '1/8 Final', 'Quarter-final', 'Semi-final', 'Third Place', 'Final'];
    }

    return labels;
}

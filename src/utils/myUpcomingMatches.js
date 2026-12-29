import { getTournamentEntryStars } from './playerStars';
import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { buildCountryLookup, lookupCountryCode } from './country';
import { buildMatchStageLabel } from './matchFixtureLabels';
import { isPublicTournament } from './tournamentVisibility';
import { isGameSessionActive, isPairLive } from './matchCenterData';
import { isDemoBracketMatch, isDemoTournament } from './tournamentDemo';
import {
    buildMatchScheduleId,
    fetchMatchSchedules,
    normalizeMatchScheduleRecord
} from './matchScheduleNegotiation';
import { normalizeSocialUrl } from './publicLinks';

const buildRankByNickname = (usersData = {}) => {
    const getLatestRating = (user) => {
        const ratings = user.ratings;
        if (typeof ratings === 'string' && ratings.includes(',')) {
            return parseFloat(ratings.split(',').at(-1)) || 0;
        }
        return parseFloat(ratings) || 0;
    };

    const rankByNickname = {};
    Object.values(usersData)
        .filter((user) => user && user.ratings !== undefined)
        .sort((a, b) => getLatestRating(b) - getLatestRating(a))
        .forEach((user, index) => {
            if (user.enteredNickname) {
                rankByNickname[user.enteredNickname] = index + 1;
            }
        });

    return rankByNickname;
};

const buildAvatarByNickname = (usersData = {}) => {
    const avatarByNickname = {};
    Object.values(usersData).forEach((user) => {
        if (user?.enteredNickname) {
            avatarByNickname[user.enteredNickname] = user.avatar || null;
        }
    });
    return avatarByNickname;
};

const buildPublicContactsByNickname = (usersData = {}) => {
    const contactsByNickname = {};
    Object.values(usersData).forEach((user) => {
        if (!user?.enteredNickname) {
            return;
        }
        contactsByNickname[user.enteredNickname] = {
            telegram: user.telegram || null,
            telegramHref: normalizeSocialUrl(user.telegram, 'telegram'),
            twitch: user.twitch || null,
            twitchHref: normalizeSocialUrl(user.twitch, 'twitch')
        };
    });
    return contactsByNickname;
};

const isSeriesComplete = (pair) => {
    const bestOf = pair.type === 'bo-5' ? 5 : pair.type === 'bo-3' ? 3 : 1;
    const winThreshold = Math.floor(bestOf / 2) + 1;
    const score1 = Number(pair.score1) || 0;
    const score2 = Number(pair.score2) || 0;
    return Boolean(pair.winner) || score1 >= winThreshold || score2 >= winThreshold;
};

const shouldSkipTournament = (tournament, tournamentId, includeDemo) => {
    if (!tournament || !isPublicTournament(tournament) || tournament.status !== 'Started!') {
        return true;
    }
    if (!includeDemo && isDemoTournament(tournament, tournamentId)) {
        return true;
    }
    if (!tournament.bracket?.playoffPairs) {
        return true;
    }
    return false;
};

const shouldIncludeTournamentForHistory = (tournament, tournamentId, includeDemo) => {
    if (!tournament || !isPublicTournament(tournament)) {
        return false;
    }
    if (!includeDemo && isDemoTournament(tournament, tournamentId)) {
        return false;
    }
    if (tournament.status !== 'Started!' && tournament.status !== 'Finished!') {
        return false;
    }
    return Boolean(tournament.bracket?.playoffPairs);
};

const enrichMatchRow = ({
    pair,
    tournament,
    tournamentId,
    stageIndex,
    pairIndex,
    normalizedPlayer,
    avatarByNickname,
    countryLookup,
    rankByNickname,
    contactsByNickname,
    schedulesByMatchId
}) => {
    const tournamentPlayers = Object.values(tournament.players || {}).filter(Boolean);
    const team1Player = tournamentPlayers.find((player) => player.name === pair.team1);
    const team2Player = tournamentPlayers.find((player) => player.name === pair.team2);
    const activeGame = (pair.games || []).find(isGameSessionActive) || null;
    const isLive = isPairLive(pair);
    const opponentName = pair.team1 === normalizedPlayer ? pair.team2 : pair.team1;
    const matchScheduleId = buildMatchScheduleId(tournamentId, stageIndex, pairIndex);
    const schedule = normalizeMatchScheduleRecord(schedulesByMatchId[matchScheduleId]);
    const opponentContacts = contactsByNickname[opponentName] || {};
    const displayTime =
        schedule.status === 'confirmed'
            ? schedule.confirmedAt
            : schedule.status === 'proposed'
              ? schedule.proposedAt
              : pair.scheduledAt || null;

    return {
        matchScheduleId,
        tournamentId,
        tournamentName: tournament.name,
        tournamentType: tournament.type || null,
        stageLabel: buildMatchStageLabel(tournament, pair, stageIndex),
        stageIndex,
        pairIndex,
        scheduledAt: displayTime,
        tournamentDate: displayTime,
        team1: pair.team1,
        team2: pair.team2,
        opponentName,
        team1Avatar: avatarByNickname[pair.team1] || null,
        team2Avatar: avatarByNickname[pair.team2] || null,
        team1CountryCode: lookupCountryCode(pair.team1, countryLookup, team1Player),
        team2CountryCode: lookupCountryCode(pair.team2, countryLookup, team2Player),
        score1: Number(pair.score1) || 0,
        score2: Number(pair.score2) || 0,
        type: pair.type,
        variant: isLive ? 'live' : 'upcoming',
        statusLabel: isLive ? 'Live' : 'Upcoming',
        team1Stars: getTournamentEntryStars(team1Player?.stars ?? pair.stars1),
        team2Stars: getTournamentEntryStars(team2Player?.stars ?? pair.stars2),
        team1Place: rankByNickname[pair.team1] || team1Player?.placeInLeaderboard || null,
        team2Place: rankByNickname[pair.team2] || team2Player?.placeInLeaderboard || null,
        castle1: activeGame?.castle1 || null,
        castle2: activeGame?.castle2 || null,
        gameNumber: activeGame ? (activeGame.gameId || 0) + 1 : (Number(pair.score1) || 0) + (Number(pair.score2) || 0) + 1,
        opponentContacts,
        schedule,
        mapLabel: pair.map || pair.template || null,
        team1TwitchLogin: contactsByNickname[pair.team1]?.twitch || null,
        team2TwitchLogin: contactsByNickname[pair.team2]?.twitch || null
    };
};

export const collectMyUpcomingMatches = (
    tournamentsData,
    playerName,
    {
        avatarByNickname = {},
        countryLookup = {},
        rankByNickname = {},
        contactsByNickname = {},
        schedulesByMatchId = {},
        includeDemo = false
    } = {}
) => {
    const normalizedPlayer = String(playerName || '').trim();
    if (!normalizedPlayer || !tournamentsData) {
        return [];
    }

    const matches = [];

    Object.keys(tournamentsData).forEach((tournamentId) => {
        const tournament = tournamentsData[tournamentId];
        if (shouldSkipTournament(tournament, tournamentId, includeDemo)) {
            return;
        }

        tournament.bracket.playoffPairs.forEach((stage, stageIndex) => {
            if (!Array.isArray(stage)) {
                return;
            }

            stage.forEach((pair, pairIndex) => {
                const isMyPair = pair.team1 === normalizedPlayer || pair.team2 === normalizedPlayer;
                if (!isMyPair || isSeriesComplete(pair)) {
                    return;
                }

                if (
                    !includeDemo &&
                    isDemoBracketMatch({ tournament, team1: pair.team1, team2: pair.team2 })
                ) {
                    return;
                }

                matches.push(
                    enrichMatchRow({
                        pair,
                        tournament,
                        tournamentId,
                        stageIndex,
                        pairIndex,
                        normalizedPlayer,
                        avatarByNickname,
                        countryLookup,
                        rankByNickname,
                        contactsByNickname,
                        schedulesByMatchId
                    })
                );
            });
        });
    });

    return matches.sort((a, b) => {
        if (a.variant === 'live' && b.variant !== 'live') {
            return -1;
        }
        if (a.variant !== 'live' && b.variant === 'live') {
            return 1;
        }
        const aPending =
            a.schedule?.status === 'proposed' && a.schedule?.proposedBy ? 0 : 1;
        const bPending =
            b.schedule?.status === 'proposed' && b.schedule?.proposedBy ? 0 : 1;
        if (aPending !== bPending) {
            return aPending - bPending;
        }
        const aTime = a.tournamentDate ? new Date(a.tournamentDate).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.tournamentDate ? new Date(b.tournamentDate).getTime() : Number.MAX_SAFE_INTEGER;
        return aTime - bTime;
    });
};

export const collectMyFinishedMatches = (
    tournamentsData,
    playerName,
    context = {}
) => {
    const normalizedPlayer = String(playerName || '').trim();
    if (!normalizedPlayer || !tournamentsData) {
        return [];
    }

    const { includeDemo = false, ...enrichContext } = context;
    const matches = [];

    Object.keys(tournamentsData).forEach((tournamentId) => {
        const tournament = tournamentsData[tournamentId];
        if (!shouldIncludeTournamentForHistory(tournament, tournamentId, includeDemo)) {
            return;
        }

        const playoffPairs = tournament.bracket.playoffPairs;
        if (!Array.isArray(playoffPairs)) {
            return;
        }

        playoffPairs.forEach((stage, stageIndex) => {
            if (!Array.isArray(stage)) {
                return;
            }
            stage.forEach((pair, pairIndex) => {
                const isMyPair = pair.team1 === normalizedPlayer || pair.team2 === normalizedPlayer;
                if (!isMyPair || !isSeriesComplete(pair)) {
                    return;
                }
                if (
                    !includeDemo &&
                    isDemoBracketMatch({ tournament, team1: pair.team1, team2: pair.team2 })
                ) {
                    return;
                }
                matches.push(
                    enrichMatchRow({
                        pair,
                        tournament,
                        tournamentId,
                        stageIndex,
                        pairIndex,
                        normalizedPlayer,
                        ...enrichContext,
                        schedulesByMatchId: enrichContext.schedulesByMatchId || {}
                    })
                );
            });
        });
    });

    return matches.sort((a, b) => {
        const aTime = a.tournamentDate ? new Date(a.tournamentDate).getTime() : 0;
        const bTime = b.tournamentDate ? new Date(b.tournamentDate).getTime() : 0;
        return bTime - aTime;
    });
};

export const splitMyMatchesByTab = (matches, currentUid) => {
    const upcoming = [];
    const pending = [];
    matches.forEach((match) => {
        const schedule = match.schedule || {};
        if (schedule.status === 'proposed' && schedule.proposedBy && schedule.proposedBy !== currentUid) {
            pending.push(match);
            return;
        }
        if (schedule.status === 'proposed' && schedule.proposedBy === currentUid) {
            upcoming.push(match);
            return;
        }
        upcoming.push(match);
    });
    return { upcoming, pending };
};

export const fetchMyUpcomingMatches = async (
    playerName,
    firebaseUrl = FIREBASE_DATABASE_URL,
    { includeDemo = false } = {}
) => {
    const normalizedPlayer = String(playerName || '').trim();
    if (!normalizedPlayer) {
        return [];
    }

    const [tournamentsResponse, usersResponse, schedulesByMatchId] = await Promise.all([
        fetch(`${firebaseUrl}/tournaments/heroes3.json`),
        fetch(`${firebaseUrl}/users.json`),
        fetchMatchSchedules(firebaseUrl)
    ]);

    if (!tournamentsResponse.ok) {
        return [];
    }

    const tournamentsData = await tournamentsResponse.json();
    const usersData = usersResponse.ok ? await usersResponse.json() : {};

    return collectMyUpcomingMatches(tournamentsData, normalizedPlayer, {
        avatarByNickname: buildAvatarByNickname(usersData),
        countryLookup: buildCountryLookup(usersData),
        rankByNickname: buildRankByNickname(usersData),
        contactsByNickname: buildPublicContactsByNickname(usersData),
        schedulesByMatchId,
        includeDemo
    });
};

export const fetchMyMatchCollections = async (
    playerName,
    firebaseUrl = FIREBASE_DATABASE_URL,
    { includeDemo = false } = {}
) => {
    const normalizedPlayer = String(playerName || '').trim();
    if (!normalizedPlayer) {
        return { active: [], finished: [] };
    }

    const [tournamentsResponse, usersResponse, schedulesByMatchId] = await Promise.all([
        fetch(`${firebaseUrl}/tournaments/heroes3.json`),
        fetch(`${firebaseUrl}/users.json`),
        fetchMatchSchedules(firebaseUrl)
    ]);

    if (!tournamentsResponse.ok) {
        return { active: [], finished: [] };
    }

    const tournamentsData = await tournamentsResponse.json();
    const usersData = usersResponse.ok ? await usersResponse.json() : {};
    const context = {
        avatarByNickname: buildAvatarByNickname(usersData),
        countryLookup: buildCountryLookup(usersData),
        rankByNickname: buildRankByNickname(usersData),
        contactsByNickname: buildPublicContactsByNickname(usersData),
        schedulesByMatchId,
        includeDemo
    };

    return {
        active: collectMyUpcomingMatches(tournamentsData, normalizedPlayer, context),
        finished: collectMyFinishedMatches(tournamentsData, normalizedPlayer, context)
    };
};
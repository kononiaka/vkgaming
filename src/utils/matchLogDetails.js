import { getApprovedCommentators } from './tournamentCommentators';
import { normalizeCastleName } from './tournamentMetaStats';
import {
    extractTwitchLogin,
    getTwitchVideosUrl,
    isTwitchRecordingUrl,
    normalizeTwitchRecordingWatchUrl
} from './twitchUtils';

const TEMPLATE_FIELD_KEYS = ['template', 'templateName', 'mapTemplate', 'mapName', 'map'];

const RECORDING_URL_KEYS = ['twitchVodUrl', 'recordingUrl', 'vodUrl', 'streamUrl', 'twitchUrl', 'videoUrl'];

export const namesMatch = (left, right) =>
    String(left || '')
        .trim()
        .toLowerCase() ===
    String(right || '')
        .trim()
        .toLowerCase();

export const formatMatchLogDate = (value) => {
    if (!value) {
        return 'Unknown date';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleString('en-GB', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
};

/** Compact date for match list rows (e.g. 20 Nov 2026, 23:24). */
export const formatMatchLogListDate = (value, { includeTime = true } = {}) => {
    if (!value) {
        return '—';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    const base = date.toLocaleString('en-GB', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });

    if (!includeTime) {
        return base;
    }

    const time = date.toLocaleString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });

    return `${base}, ${time}`;
};

export const formatMatchLogGameType = (gameType) => {
    const normalized = String(gameType ?? '')
        .toLowerCase()
        .trim();

    if (normalized === '5' || normalized === 'bo5' || normalized === 'bo-5') {
        return 'BO-5';
    }

    if (normalized === '1' || normalized === 'bo1' || normalized === 'bo-1') {
        return 'BO-1';
    }

    if (normalized === '3' || normalized === 'bo3' || normalized === 'bo-3') {
        return 'BO-3';
    }

    if (!gameType) {
        return null;
    }

    return String(gameType).toUpperCase();
};

const normalizeMapGame = (mapGame = {}) => ({
    ...mapGame,
    castle1: normalizeCastleName(mapGame.castle1) || mapGame.castle1 || '',
    castle2: normalizeCastleName(mapGame.castle2) || mapGame.castle2 || ''
});

export const collectMatchLogCastleNames = (game) => {
    if (!game) {
        return [];
    }

    const names = new Set();
    const add = (raw) => {
        const name = normalizeCastleName(raw);
        if (name) {
            names.add(name);
        }
    };

    add(game.opponent1Castle);
    add(game.opponent2Castle);
    (game.games || []).forEach((mapGame) => {
        add(mapGame.castle1);
        add(mapGame.castle2);
    });

    return [...names];
};

export const matchLogIncludesCastle = (game, castleFilter) => {
    const query = String(castleFilter || '').trim();
    if (!query) {
        return true;
    }

    const target = normalizeCastleName(query) || query;
    return collectMatchLogCastleNames(game).some((name) => namesMatch(name, target));
};

export const collectMatchLogTemplateStrings = (game) => {
    if (!game) {
        return [];
    }

    const values = new Set();
    const add = (raw) => {
        if (typeof raw === 'string' && raw.trim()) {
            values.add(raw.trim());
        }
    };

    add(game.gameName);
    (game.games || []).forEach((mapGame) => {
        TEMPLATE_FIELD_KEYS.forEach((key) => add(mapGame[key]));
    });

    return [...values];
};

export const matchLogIncludesTemplate = (game, templateQuery) => {
    const query = String(templateQuery || '').trim().toLowerCase();
    if (!query) {
        return true;
    }

    return collectMatchLogTemplateStrings(game).some((value) => value.toLowerCase().includes(query));
};

export const getMatchLogRowCastles = (game) => {
    const firstMap = game?.games?.[0];
    return {
        castle1: normalizeCastleName(game?.opponent1Castle) || normalizeCastleName(firstMap?.castle1) || null,
        castle2: normalizeCastleName(game?.opponent2Castle) || normalizeCastleName(firstMap?.castle2) || null
    };
};

export const getMatchLogRowColors = (game) => {
    const firstMap = game?.games?.[0];
    return {
        color1: firstMap?.color1 || null,
        color2: firstMap?.color2 || null
    };
};

export const formatMatchLogSideColor = (color) => {
    const normalized = String(color || '')
        .trim()
        .toLowerCase();
    if (normalized === 'red' || normalized === 'blue') {
        return normalized.charAt(0).toUpperCase() + normalized.slice(1);
    }
    return null;
};

export const isMatchLogWinner = (game, playerName) => namesMatch(game?.winner, playerName);

/** HoMM3 restart notation used in reporting (1.11 / 1.12 rules). */
export const formatMatchLogRestartCounts = (count111, count112) => {
    const first = Number(count111) || 0;
    const second = Number(count112) || 0;
    if (first <= 0 && second <= 0) {
        return '';
    }

    const parts = [];
    if (first > 0) {
        parts.push(`${first}×1.11`);
    }
    if (second > 0) {
        parts.push(`${second}×1.12`);
    }
    return parts.join(', ');
};

export const formatMatchLogGoldBid = (value) => {
    if (value == null || value === '') {
        return null;
    }

    const amount = Number(value);
    if (!Number.isFinite(amount)) {
        return String(value);
    }

    const formatted = Math.abs(amount).toLocaleString('en-US');
    if (amount > 0) {
        return `+${formatted}`;
    }
    if (amount < 0) {
        return `−${formatted}`;
    }
    return '0';
};

/** Gold bids and restart notation for compact match log rows (first map, same as colors). */
export const getMatchLogRowPlayerStats = (game) => {
    const maps = Array.isArray(game?.games) ? game.games : [];
    const mapGame = maps[0];
    const isNested = Boolean(mapGame && maps.length > 0);
    const source = isNested ? mapGame : game || {};

    return {
        gold1: formatMatchLogGoldBid(isNested ? mapGame.gold1 : game?.gold1),
        gold2: formatMatchLogGoldBid(isNested ? mapGame.gold2 : game?.gold2),
        restart1: formatMatchLogRestartCounts(source.restart1_111, source.restart1_112),
        restart2: formatMatchLogRestartCounts(source.restart2_111, source.restart2_112)
    };
};

const pickMapTemplate = (mapGame = {}, game = {}) => {
    for (const key of TEMPLATE_FIELD_KEYS) {
        const value = mapGame[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return typeof game.gameName === 'string' && game.gameName.trim() ? game.gameName.trim() : null;
};

/** Per-map payload for expandable match log rows. */
export const buildMatchLogExpandedMaps = (game) => {
    if (!game) {
        return [];
    }

    const maps = Array.isArray(game.games) ? game.games : [];
    const buildSide = (mapGame, index) => {
        const isNested = Boolean(mapGame && maps.length > 0);
        const source = isNested ? mapGame : game;

        return {
            label: `Map ${isNested ? (mapGame.gameId ?? index) + 1 : 1}`,
            template: isNested ? pickMapTemplate(mapGame, game) : game.gameName || null,
            castle1:
                normalizeCastleName(isNested ? mapGame.castle1 : game.opponent1Castle) ||
                normalizeCastleName(game.opponent1Castle) ||
                null,
            castle2:
                normalizeCastleName(isNested ? mapGame.castle2 : game.opponent2Castle) ||
                normalizeCastleName(game.opponent2Castle) ||
                null,
            color1: (isNested ? mapGame.color1 : null) || null,
            color2: (isNested ? mapGame.color2 : null) || null,
            gold1: formatMatchLogGoldBid(isNested ? mapGame.gold1 : null),
            gold2: formatMatchLogGoldBid(isNested ? mapGame.gold2 : null),
            restart1: formatMatchLogRestartCounts(
                isNested ? mapGame.restart1_111 : source.restart1_111,
                isNested ? mapGame.restart1_112 : source.restart1_112
            ),
            restart2: formatMatchLogRestartCounts(
                isNested ? mapGame.restart2_111 : source.restart2_111,
                isNested ? mapGame.restart2_112 : source.restart2_112
            ),
            mapWinner:
                (isNested ? mapGame.gameWinner || mapGame.winner : null) || game.winner || ''
        };
    };

    if (maps.length === 0) {
        return [buildSide(null, 0)];
    }

    return maps.map((mapGame, index) => buildSide(mapGame, index));
};

/** Compact row tags derived from map metadata; safe when fields are missing. */
export const buildMatchLogRowTags = (game) => {
    if (!game) {
        return [];
    }

    const tags = [];
    const templates = collectMatchLogTemplateStrings(game);
    if (templates.length > 0) {
        tags.push({ kind: 'template', label: templates[0] });
    }

    const maps = Array.isArray(game.games) ? game.games : [];
    const hasGold = maps.some((mapGame) => mapGame.gold1 != null || mapGame.gold2 != null);
    const hasRestarts = maps.some(
        (mapGame) =>
            mapGame.restart1_111 ||
            mapGame.restart1_112 ||
            mapGame.restart2_111 ||
            mapGame.restart2_112
    );

    if (maps.length > 1) {
        tags.push({ kind: 'maps', label: `${maps.length} maps` });
    }
    if (hasGold) {
        tags.push({ kind: 'gold', label: 'Gold bid' });
    }
    if (hasRestarts && maps.length === 1) {
        const mapGame = maps[0];
        const restart1 = formatMatchLogRestartCounts(mapGame.restart1_111, mapGame.restart1_112);
        const restart2 = formatMatchLogRestartCounts(mapGame.restart2_111, mapGame.restart2_112);
        const restartLabel = [restart1, restart2].filter(Boolean).join(' · ');
        if (restartLabel) {
            tags.push({ kind: 'restarts', label: `↻ ${restartLabel}` });
        }
    } else if (hasRestarts) {
        tags.push({ kind: 'restarts', label: '↻ Restarts' });
    }

    return tags;
};

export const normalizeMatchLogGame = (raw = {}, id = '') => ({
    id,
    date: raw.date || null,
    gameName: raw.gameName || null,
    gameType: raw.gameType || null,
    tournamentName: raw.tournamentName || null,
    tournamentId: raw.tournamentId || null,
    stage: raw.stage || null,
    stageIndex: raw.stageIndex ?? null,
    pairIndex: raw.pairIndex ?? null,
    opponent1: raw.opponent1 || '',
    opponent1Castle: normalizeCastleName(raw.opponent1Castle) || raw.opponent1Castle || '',
    opponent2: raw.opponent2 || '',
    opponent2Castle: normalizeCastleName(raw.opponent2Castle) || raw.opponent2Castle || '',
    score: raw.score || '',
    winner: raw.winner || '',
    matchKey: raw.matchKey || id,
    streamUrl: raw.streamUrl || null,
    streamLogin: raw.streamLogin || null,
    twitchRecording: raw.twitchRecording || null,
    games: Array.isArray(raw.games) ? raw.games.map((mapGame) => normalizeMapGame(mapGame)) : []
});

const collectRecordingUrls = (source, bucket = []) => {
    if (!source || typeof source !== 'object') {
        return bucket;
    }

    RECORDING_URL_KEYS.forEach((key) => {
        const value = source[key];
        if (typeof value === 'string' && value.trim()) {
            bucket.push(value.trim());
        }
    });

    return bucket;
};

export const findBracketMatchForGame = (tournamentsData, game) => {
    if (!tournamentsData || !game) {
        return null;
    }

    const tournamentEntries =
        game.tournamentId && tournamentsData[game.tournamentId]
            ? [[game.tournamentId, tournamentsData[game.tournamentId]]]
            : Object.entries(tournamentsData).filter(([, tournament]) =>
                  namesMatch(tournament?.name, game.tournamentName)
              );

    for (const [tournamentId, tournament] of tournamentEntries) {
        const stages = tournament?.bracket?.playoffPairs;
        if (!Array.isArray(stages)) {
            continue;
        }

        if (game.stageIndex != null && game.pairIndex != null) {
            const pair = stages[game.stageIndex]?.[game.pairIndex];
            if (pair) {
                return {
                    tournamentId,
                    tournament,
                    stageIndex: game.stageIndex,
                    pairIndex: game.pairIndex,
                    pair,
                    stageLabel: game.stage || pair.stage || null
                };
            }
        }

        for (let stageIndex = 0; stageIndex < stages.length; stageIndex += 1) {
            const stage = stages[stageIndex];
            if (!Array.isArray(stage)) {
                continue;
            }

            for (let pairIndex = 0; pairIndex < stage.length; pairIndex += 1) {
                const pair = stage[pairIndex];
                const matched =
                    (namesMatch(pair.team1, game.opponent1) && namesMatch(pair.team2, game.opponent2)) ||
                    (namesMatch(pair.team1, game.opponent2) && namesMatch(pair.team2, game.opponent1));

                if (matched) {
                    return {
                        tournamentId,
                        tournament,
                        stageIndex,
                        pairIndex,
                        pair,
                        stageLabel: pair.stage || game.stage || null
                    };
                }
            }
        }
    }

    return null;
};

export const resolveMatchLogRecordingLinks = (game, bracketContext = null, usersData = {}) => {
    const links = [];
    const seen = new Set();

    const addLink = (label, url) => {
        const normalized = normalizeTwitchRecordingWatchUrl(url);
        if (!normalized || seen.has(normalized)) {
            return;
        }

        seen.add(normalized);
        links.push({
            label,
            url: normalized,
            isRecording: isTwitchRecordingUrl(normalized)
        });
    };

    collectRecordingUrls(game).forEach((url) => addLink('Twitch recording', url));

    if (game.twitchRecording) {
        addLink('Twitch recording', game.twitchRecording);
    }

    (game.games || []).forEach((mapGame, index) => {
        collectRecordingUrls(mapGame).forEach((url) => addLink(`Map ${index + 1} recording`, url));
    });

    const pair = bracketContext?.pair;
    if (pair) {
        collectRecordingUrls(pair).forEach((url) => addLink('Match stream recording', url));
    }

    const logins = new Set();
    const registerLogin = (value) => {
        const login = extractTwitchLogin(value);
        if (login) {
            logins.add(login);
        }
    };

    registerLogin(game.streamUrl);
    registerLogin(game.streamLogin);
    if (pair) {
        registerLogin(pair.streamUrl);
        registerLogin(pair.streamLogin);
    }

    [game.opponent1, game.opponent2].forEach((nickname) => {
        const user = Object.values(usersData || {}).find((entry) => namesMatch(entry?.enteredNickname, nickname));
        registerLogin(user?.twitch);
        registerLogin(user?.twitchDisplayName);
    });

    getApprovedCommentators(bracketContext?.tournament).forEach((commentator) => {
        registerLogin(commentator.twitchLogin);
    });

    logins.forEach((login) => {
        addLink(`Twitch VODs @${login}`, getTwitchVideosUrl(login));
    });

    return links;
};

export const buildMatchLogMapRows = (game) => {
    const maps = Array.isArray(game.games) ? game.games : [];

    if (maps.length === 0) {
        return [
            {
                label: 'Map 1',
                castle1: game.opponent1Castle,
                castle2: game.opponent2Castle,
                winner: game.winner,
                gold1: null,
                gold2: null,
                restarts: null
            }
        ];
    }

    return maps.map((mapGame, index) => {
        const restart1 = formatMatchLogRestartCounts(mapGame.restart1_111, mapGame.restart1_112);
        const restart2 = formatMatchLogRestartCounts(mapGame.restart2_111, mapGame.restart2_112);
        const restarts =
            restart1 || restart2
                ? [restart1 && `P1: ${restart1}`, restart2 && `P2: ${restart2}`].filter(Boolean).join(' · ')
                : null;

        return {
            label: `Map ${(mapGame.gameId ?? index) + 1}`,
            template: pickMapTemplate(mapGame, game),
            castle1: normalizeCastleName(mapGame.castle1) || mapGame.castle1 || '',
            castle2: normalizeCastleName(mapGame.castle2) || mapGame.castle2 || '',
            winner: mapGame.gameWinner || mapGame.winner || '',
            gold1: mapGame.gold1 ?? null,
            gold2: mapGame.gold2 ?? null,
            restart1,
            restart2,
            restarts
        };
    });
};

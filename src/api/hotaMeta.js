import { FIREBASE_FUNCTIONS_BASE } from '../config/firebase';

const callHotaFunction = async (name, data = {}) => {
    const res = await fetch(`${FIREBASE_FUNCTIONS_BASE}/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data })
    });

    const payload = await res.json().catch(() => ({}));

    if (!res.ok) {
        throw new Error(payload?.error?.message || `HotA Meta request failed (${name})`);
    }

    return payload.result;
};

/** Leaderboard fetch size used for site-wide HotA Meta rating lookups (e.g. min-rating cups). */
export const HOTA_RATING_LEADERBOARD_LIMIT = 500;

export const HOTA_FACTIONS = [
    { id: 0, name: 'Castle', konoplayName: 'Castle' },
    { id: 1, name: 'Rampart', konoplayName: 'Rampart' },
    { id: 2, name: 'Tower', konoplayName: 'Tower' },
    { id: 3, name: 'Inferno', konoplayName: 'Inferno' },
    { id: 4, name: 'Necropolis', konoplayName: 'Necropolis' },
    { id: 5, name: 'Dungeon', konoplayName: 'Dungeon' },
    { id: 6, name: 'Stronghold', konoplayName: 'Stronghold' },
    { id: 7, name: 'Fortress', konoplayName: 'Fortress' },
    { id: 8, name: 'Conflux', konoplayName: 'Conflux' },
    { id: 9, name: 'Cove', konoplayName: 'Cove' },
    { id: 10, name: 'Factory', konoplayName: 'Factory' },
    { id: 11, name: 'Bulwark', konoplayName: 'Kronverk' }
];

export const searchHotaPlayers = async (query) => {
    const { results } = await callHotaFunction('hotaSearch', { query });
    return results || [];
};

export const fetchHotaSummary = async () => {
    const { summary } = await callHotaFunction('hotaSummary');
    return summary;
};

/** Turn proxy payloads (array, sparse id-index, or metadata rows) into ranked stat rows. */
export const normalizeHotaFactionRows = (raw) => {
    let list = raw;
    if (list == null) {
        return [];
    }
    if (!Array.isArray(list) && typeof list === 'object') {
        list = Object.values(list).filter(Boolean);
    }
    if (!Array.isArray(list)) {
        return [];
    }

    return list
        .map((row) => {
            if (!row || typeof row !== 'object') {
                return null;
            }
            const faction_id = row.faction_id ?? row.id;
            const mapping = HOTA_FACTIONS.find((entry) => entry.id === faction_id);
            const faction_name = row.faction_name ?? row.name ?? mapping?.name;
            if (faction_id == null && !faction_name) {
                return null;
            }
            const games = row.games;
            if (games == null || !Number.isFinite(Number(games))) {
                return null;
            }
            return {
                faction_id,
                faction_name,
                games: Number(games),
                wins: row.wins != null ? Number(row.wins) : undefined,
                winrate: Number(row.winrate),
                pick_rate: row.pick_rate != null ? Number(row.pick_rate) : undefined
            };
        })
        .filter(Boolean)
        .sort((a, b) => (b.winrate || 0) - (a.winrate || 0) || (b.games || 0) - (a.games || 0));
};

export const fetchHotaFactions = async () => {
    const { factions } = await callHotaFunction('hotaFactions');
    let rows = normalizeHotaFactionRows(factions);
    if (rows.length > 0) {
        return rows;
    }

    // Upstream /factions list is metadata-only; stats live at /factions/stats. If the
    // deployed proxy is still on the old path, read ranked stats directly (CORS-friendly).
    try {
        const res = await fetch('https://hotameta.com/api/factions/stats');
        if (res.ok) {
            const payload = await res.json();
            rows = normalizeHotaFactionRows(payload.factions);
        }
    } catch {
        // Prefer empty state in the UI over throwing
    }
    return rows;
};

export const fetchHotaPlayer = async (playerId) => {
    const { player } = await callHotaFunction('hotaPlayer', { playerId });
    return player;
};

export const fetchHotaLeaderboard = async ({ limit = 100 } = {}) => {
    const { leaderboard } = await callHotaFunction('hotaLeaderboard', { limit });
    return leaderboard || [];
};

export const fetchHotaWinProb = async (player1, player2) => {
    const a = String(player1 || '').trim();
    const b = String(player2 || '').trim();
    if (a.length < 2 || b.length < 2) {
        return null;
    }

    // HotA Meta documents CORS for public read endpoints, so the browser can
    // call winprob directly. That avoids depending on an undeployed Firebase proxy.
    try {
        const res = await fetch(
            `https://hotameta.com/api/h2h/${encodeURIComponent(a)}/${encodeURIComponent(b)}/winprob`
        );
        if (!res.ok) {
            return null;
        }
        return await res.json();
    } catch {
        return null;
    }
};

export const findHotaLeaderboardEntry = (nickname, leaderboard) => {
    const query = nickname?.trim().toLowerCase();
    if (!query || !Array.isArray(leaderboard)) {
        return null;
    }

    return leaderboard.find((entry) => entry.username?.toLowerCase() === query) || null;
};

export const findHotaLeaderboardRank = (nickname, leaderboard) => {
    const entry = findHotaLeaderboardEntry(nickname, leaderboard);
    if (!entry) {
        return null;
    }

    const index = leaderboard.findIndex((row) => row === entry);
    return index >= 0 ? index + 1 : null;
};

export const fetchHotaPlayerMatches = async (playerId, { limit = 50, heroId = null } = {}) => {
    const payload = { playerId, limit };
    if (heroId != null) {
        payload.heroId = heroId;
    }
    const { matches } = await callHotaFunction('hotaPlayerMatches', payload);
    return matches || [];
};

export const getHotaPlayerUrl = (playerId) => `https://hotameta.com/player/${playerId}`;

const mapFactionName = (factionName) => {
    const mapping = HOTA_FACTIONS.find((entry) => entry.name === factionName);
    return mapping?.konoplayName || factionName;
};

export const deriveHotaTradeStats = (matches, playerId) => {
    if (!Array.isArray(matches) || !playerId) {
        return null;
    }

    const trades = matches
        .map((match) => {
            if (match.p1_player_id === playerId) {
                return match.p1_trade;
            }
            if (match.p2_player_id === playerId) {
                return match.p2_trade;
            }
            return null;
        })
        .filter((trade) => trade != null && Number.isFinite(Number(trade)));

    if (!trades.length) {
        return null;
    }

    const total = trades.reduce((sum, trade) => sum + Number(trade), 0);

    return {
        averageTrade: total / trades.length,
        games: trades.length
    };
};

export const deriveHotaPlayerSummary = (profile) => {
    const summary = profile?.summary;
    if (!summary) {
        return null;
    }

    return {
        wins: summary.wins ?? 0,
        losses: summary.losses ?? 0,
        totalGames: summary.games ?? 0,
        winRate: summary.winrate ?? 0,
        rating: summary.current_rating,
        peakRating: summary.peak_rating,
        avgDurationMin: summary.avg_duration_min
    };
};

export const deriveBestWorstFaction = (profile, minGames = 3) => {
    const factions = (profile?.faction_stats || []).filter((row) => row.games >= minGames);
    if (!factions.length) {
        return { best: null, worst: null };
    }

    const sorted = [...factions].sort((a, b) => b.winrate - a.winrate);
    const toCard = (row) => ({
        castle: mapFactionName(row.faction_name),
        wins: row.wins,
        loses: row.games - row.wins,
        winrate: row.winrate
    });

    return {
        best: toCard(sorted[0]),
        worst: toCard(sorted[sorted.length - 1])
    };
};

export const deriveBestWorstOpponent = (profile, minGames = 3) => {
    const opponents = (profile?.opponents || []).filter((row) => row.games >= minGames);
    if (!opponents.length) {
        return { best: null, worst: null };
    }

    const sorted = [...opponents].sort((a, b) => b.winrate - a.winrate);
    const toCard = (row) => ({
        opponent: row.opp_name,
        wins: row.wins,
        loses: row.games - row.wins,
        winrate: row.winrate
    });

    return {
        best: toCard(sorted[0]),
        worst: toCard(sorted[sorted.length - 1])
    };
};

export const fetchHotaPlayerByLobbyNickname = async (nickname) => {
    const query = nickname?.trim();
    if (!query || query.length < 2) {
        return { status: 'invalid' };
    }

    const results = await searchHotaPlayers(query);
    const exact = results.find((entry) => entry.username?.toLowerCase() === query.toLowerCase());

    if (!exact) {
        return {
            status: 'not_found',
            query,
            suggestions: results.filter((entry) => entry.username).slice(0, 5)
        };
    }

    const [profile, matches] = await Promise.all([
        fetchHotaPlayer(exact.player_id),
        fetchHotaPlayerMatches(exact.player_id, { limit: 50 })
    ]);

    return {
        status: 'ok',
        playerId: exact.player_id,
        username: exact.username,
        profile,
        matches
    };
};

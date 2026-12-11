const MATCHERINO_HOST_PATTERN = /(^|\.)matcherino\.com$/i;

export const MATCHERINO_BOUNTY_API = 'https://api.matcherino.com/__api/bounties/findById';
export const MIN_MATCHERINO_SEED_USD = 10;

const BOUNTY_ID_PATTERNS = [
    /\/tournament\/(\d+)(?:\/)?$/i,
    /\/t\/[^/]+\/(\d+)(?:\/)?$/i,
    /\/bounty\/(\d+)(?:\/)?$/i,
    /\/b\/(\d+)(?:\/)?$/i,
    /[?&]id=(\d+)/i,
    /[?&]sourceId=(\d+)/i
];

const bountyCache = new Map();
const BOUNTY_CACHE_TTL_MS = 60_000;

export const normalizeMatcherinoUrl = (raw) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
        return null;
    }

    try {
        const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
        if (!MATCHERINO_HOST_PATTERN.test(url.hostname)) {
            return null;
        }
        if (url.protocol !== 'https:' && url.protocol !== 'http:') {
            return null;
        }
        return url.toString();
    } catch {
        return null;
    }
};

export const getTournamentMatcherinoUrl = (tournament) => normalizeMatcherinoUrl(tournament?.matcherinoUrl);

export const extractMatcherinoBountyId = (rawUrl) => {
    const normalized = normalizeMatcherinoUrl(rawUrl);
    const candidate = normalized || String(rawUrl || '').trim();
    if (!candidate) {
        return null;
    }

    if (/^\d+$/.test(candidate)) {
        return candidate;
    }

    try {
        const url = new URL(candidate.includes('://') ? candidate : `https://${candidate}`);
        for (const pattern of BOUNTY_ID_PATTERNS) {
            const fromPath = url.pathname.match(pattern);
            if (fromPath?.[1]) {
                return fromPath[1];
            }
            const fromSearch = url.search.match(pattern);
            if (fromSearch?.[1]) {
                return fromSearch[1];
            }
        }
    } catch {
        return null;
    }

    return null;
};

export const matcherinoCentsToUsd = (cents) => Math.round((Number(cents) || 0)) / 100;

export const mapMatcherinoTransactionsToSupporters = (transactions = [], { limit = 50 } = {}) =>
    transactions
        .filter((tx) => matcherinoCentsToUsd(tx?.amount) > 0)
        .sort((a, b) => {
            const aMs = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
            const bMs = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
            return bMs - aMs;
        })
        .slice(0, limit)
        .map((tx) => ({
            id: String(tx.id),
            nickname: tx.displayName || tx.userName || 'Supporter',
            amountUsd: matcherinoCentsToUsd(tx.amount),
            message: String(tx.comment || '').trim(),
            at: tx.createdAt || null
        }));

export const parseMatcherinoBountyPayload = (payload) => {
    const body = payload?.body ?? payload;
    if (!body || typeof body !== 'object') {
        return { ok: false, reason: 'invalid_payload' };
    }

    const balanceUsd = matcherinoCentsToUsd(body.balance ?? body.totalBalance ?? 0);
    const supporters = mapMatcherinoTransactionsToSupporters(body.transactions);

    return {
        ok: true,
        bountyId: body.id != null ? String(body.id) : null,
        balanceUsd,
        supporters
    };
};

export const clearMatcherinoBountyCache = () => {
    bountyCache.clear();
};

export const fetchMatcherinoBountyById = async (bountyId, { fetchFn = fetch, ttlMs = BOUNTY_CACHE_TTL_MS } = {}) => {
    const id = String(bountyId || '').trim();
    if (!id) {
        return { ok: false, reason: 'missing_id' };
    }

    const cached = bountyCache.get(id);
    if (cached && Date.now() - cached.at < ttlMs) {
        return cached.data;
    }

    try {
        const response = await fetchFn(`${MATCHERINO_BOUNTY_API}?id=${encodeURIComponent(id)}`);
        if (!response.ok) {
            return { ok: false, reason: 'http_error', status: response.status };
        }

        const payload = await response.json();
        const parsed = parseMatcherinoBountyPayload(payload);
        if (!parsed.ok) {
            return parsed;
        }

        bountyCache.set(id, { at: Date.now(), data: parsed });
        return parsed;
    } catch {
        return { ok: false, reason: 'network_error' };
    }
};

export const fetchMatcherinoBountyByUrl = async (rawUrl, options = {}) => {
    const bountyId = extractMatcherinoBountyId(rawUrl);
    if (!bountyId) {
        return { ok: false, reason: 'invalid_url' };
    }

    return fetchMatcherinoBountyById(bountyId, options);
};

/**
 * @returns {{ status: 'ok' | 'below_minimum' | 'skipped', balanceUsd?: number, reason?: string }}
 */
export const MIN_MATCHERINO_SLOT_PRIORITY_USD = MIN_MATCHERINO_SEED_USD;

const normalizeMatchText = (value) =>
    String(value || '')
        .trim()
        .toLowerCase();

/** Case-insensitive substring match of player nickname against contributor nickname or message. */
export const findMatcherinoContributionForPlayer = (
    playerName,
    supporters = [],
    { minAmountUsd = MIN_MATCHERINO_SLOT_PRIORITY_USD } = {}
) => {
    const needle = normalizeMatchText(playerName);
    if (!needle) {
        return null;
    }

    for (const supporter of supporters) {
        const amountUsd = Number(supporter?.amountUsd) || 0;
        if (amountUsd < minAmountUsd) {
            continue;
        }
        const nickname = normalizeMatchText(supporter?.nickname);
        const message = normalizeMatchText(supporter?.message);
        if ((nickname && nickname.includes(needle)) || (message && message.includes(needle))) {
            return supporter;
        }
    }

    return null;
};

export const validateMatcherinoPrizePoolSeed = async (rawUrl, options = {}) => {
    const live = await fetchMatcherinoBountyByUrl(rawUrl, options);
    if (!live.ok) {
        return { status: 'skipped', reason: live.reason || 'unavailable' };
    }

    if (live.balanceUsd < MIN_MATCHERINO_SEED_USD) {
        return { status: 'below_minimum', balanceUsd: live.balanceUsd };
    }

    return { status: 'ok', balanceUsd: live.balanceUsd };
};

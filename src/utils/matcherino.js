const MATCHERINO_HOST_PATTERN = /(^|\.)matcherino\.com$/i;
const MATCHERINO_API_ORIGIN = 'https://api.matcherino.com';

export const MATCHERINO_BOUNTY_API = `${MATCHERINO_API_ORIGIN}/__api/bounties/findById`;
export const MATCHERINO_BOUNTY_FIND_URL_API = `${MATCHERINO_API_ORIGIN}/__api/bounties/find`;
export const MATCHERINO_TRANSACTIONS_LIST_API = `${MATCHERINO_API_ORIGIN}/__api/transactions/list`;
export const MATCHERINO_PARTICIPANTS_LIST_API = `${MATCHERINO_API_ORIGIN}/__api/participants/list`;
export const MIN_MATCHERINO_SEED_USD = 10;

/** Same-origin dev proxy (see src/setupProxy.js) — avoids CORS failures on localhost. */
export const shouldUseMatcherinoDevProxy = () => {
    if (process.env.REACT_APP_MATCHERINO_PROXY === 'false') {
        return false;
    }
    if (typeof window === 'undefined') {
        return false;
    }
    return (
        process.env.NODE_ENV === 'development' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    );
};

export const resolveMatcherinoApiUrl = (absoluteApiUrl) => {
    const url = String(absoluteApiUrl || '').trim();
    if (!shouldUseMatcherinoDevProxy() || !url.startsWith(MATCHERINO_API_ORIGIN)) {
        return url;
    }
    return `/matcherino-proxy${url.slice(MATCHERINO_API_ORIGIN.length)}`;
};

const SESSION_CACHE_PREFIX = 'matcherino:bounty:';

const BOUNTY_ID_PATTERNS = [
    /\/tournaments\/(\d+)/i,
    /\/tournament\/(\d+)/i,
    /\/t\/[^/]+\/(\d+)/i,
    /\/bounty\/(\d+)/i,
    /\/b\/(\d+)/i,
    /[?&]id=(\d+)/i,
    /[?&]sourceId=(\d+)/i
];

const bountyCache = new Map();
const BOUNTY_CACHE_TTL_MS = 4 * 60 * 1000;

const GENERIC_BANNER_FRAGMENTS = [
    'matcherino-default',
    '/defaults/',
    'placeholder',
    'default-banner'
];

export const sanitizeMatcherinoPlainText = (raw, { maxLength = 4000 } = {}) => {
    const stripped = String(raw || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_~`>#]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    if (!stripped) {
        return '';
    }

    if (stripped.length <= maxLength) {
        return stripped;
    }

    return `${stripped.slice(0, maxLength - 1).trim()}…`;
};

export const formatMatcherinoUsd = (amountUsd) => {
    const value = Number(amountUsd) || 0;
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: value % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2
    }).format(value);
};

export const formatMatcherinoStatusLabel = (status) => {
    const normalized = String(status || '')
        .trim()
        .toLowerCase();
    if (!normalized) {
        return 'Unknown';
    }
    if (normalized === 'created' || normalized === 'published') {
        return 'Scheduled';
    }
    if (normalized === 'live' || normalized === 'started') {
        return 'Live';
    }
    if (normalized === 'completed' || normalized === 'finalized') {
        return 'Completed';
    }
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

export const isUsableMatcherinoBannerUrl = (rawUrl) => {
    const url = String(rawUrl || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
        return false;
    }

    const lower = url.toLowerCase();
    return !GENERIC_BANNER_FRAGMENTS.some((fragment) => lower.includes(fragment));
};

export const pickMatcherinoBannerUrl = (body) => {
    const candidates = [
        body?.heroImg,
        body?.thumbnailImg,
        body?.meta?.backgroundImg,
        body?.banner,
        body?.backgroundImage,
        body?.image
    ];

    for (const candidate of candidates) {
        if (isUsableMatcherinoBannerUrl(candidate)) {
            return String(candidate).trim();
        }
    }

    return null;
};

export const parseMatcherinoCrowdfundingGoalUsd = (body) => {
    const metaGoal = Number(body?.meta?.goal);
    if (Number.isFinite(metaGoal) && metaGoal > 0) {
        return matcherinoCentsToUsd(metaGoal);
    }

    const donationGoal = Number(body?.donation?.goal);
    if (Number.isFinite(donationGoal) && donationGoal > 0) {
        return matcherinoCentsToUsd(donationGoal);
    }

    const bodyGoal = Number(body?.goal);
    if (Number.isFinite(bodyGoal) && bodyGoal > 0) {
        return matcherinoCentsToUsd(bodyGoal);
    }

    return 0;
};

export const parseMatcherinoStretchGoals = (body) => {
    const rewards = Array.isArray(body?.rewards) ? body.rewards : [];
    const balanceUsd = matcherinoCentsToUsd(body?.balance ?? body?.totalBalance ?? 0);

    return rewards
        .map((reward, index) => {
            const title = sanitizeMatcherinoPlainText(reward?.title || reward?.description || reward?.name, {
                maxLength: 160
            });
            if (!title) {
                return null;
            }

            let thresholdUsd = Number(reward?.threshold ?? reward?.goal ?? reward?.amount);
            if (!Number.isFinite(thresholdUsd) || thresholdUsd <= 0) {
                thresholdUsd = 0;
            } else {
                thresholdUsd = matcherinoCentsToUsd(thresholdUsd);
            }

            const unlocked =
                reward?.unlocked === true ||
                reward?.reached === true ||
                (thresholdUsd > 0 && balanceUsd >= thresholdUsd);

            return {
                id: String(reward?.id ?? index),
                title,
                thresholdUsd,
                unlocked
            };
        })
        .filter(Boolean);
};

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

        if (/\/admin(\/|$)/i.test(url.pathname)) {
            url.pathname = url.pathname.replace(/\/admin(?:\/.*)?$/i, '') || '/';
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
        if (!MATCHERINO_HOST_PATTERN.test(url.hostname)) {
            return null;
        }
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

export const mapMatcherinoTransactionsToSupporters = (transactions, { limit = 50 } = {}) =>
    (Array.isArray(transactions) ? transactions : [])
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

const readSessionCache = (key) => {
    if (typeof sessionStorage === 'undefined') {
        return null;
    }

    try {
        const raw = sessionStorage.getItem(`${SESSION_CACHE_PREFIX}${key}`);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

const writeSessionCache = (key, data, ttlMs) => {
    if (typeof sessionStorage === 'undefined') {
        return;
    }

    try {
        sessionStorage.setItem(
            `${SESSION_CACHE_PREFIX}${key}`,
            JSON.stringify({
                at: Date.now(),
                ttlMs,
                data
            })
        );
    } catch {
        // Ignore quota / private-mode errors.
    }
};

const readCachedBounty = (cacheKey, ttlMs) => {
    const memory = bountyCache.get(cacheKey);
    if (memory && Date.now() - memory.at < ttlMs) {
        return memory.data;
    }

    const session = readSessionCache(cacheKey);
    if (session && Date.now() - session.at < (session.ttlMs ?? ttlMs)) {
        bountyCache.set(cacheKey, { at: session.at, data: session.data });
        return session.data;
    }

    return null;
};

const writeCachedBounty = (cacheKey, data, ttlMs) => {
    const at = Date.now();
    bountyCache.set(cacheKey, { at, data });
    writeSessionCache(cacheKey, data, ttlMs);
};

export const parseMatcherinoBountyPayload = (payload) => {
    let body = null;
    if (payload && typeof payload === 'object') {
        if (payload.body != null && typeof payload.body === 'object') {
            body = payload.body;
        } else if (
            payload.id != null ||
            payload.title != null ||
            payload.balance != null ||
            payload.totalBalance != null
        ) {
            body = payload;
        }
    }

    if (!body || typeof body !== 'object') {
        return { ok: false, reason: 'invalid_payload' };
    }

    const balanceUsd = matcherinoCentsToUsd(body.balance ?? body.totalBalance ?? 0);
    const goalUsd = parseMatcherinoCrowdfundingGoalUsd(body);
    const supporters = mapMatcherinoTransactionsToSupporters(body.transactions);
    const organizer = body.owner || body.creator || body.organizer || null;
    const descriptionSource = body.shortDescription || body.description || body.rules || '';

    return {
        ok: true,
        bountyId: body.id != null ? String(body.id) : null,
        balanceUsd,
        goalUsd,
        supporters,
        title: sanitizeMatcherinoPlainText(body.title, { maxLength: 200 }),
        description: sanitizeMatcherinoPlainText(descriptionSource),
        bannerUrl: pickMatcherinoBannerUrl(body),
        startsAt: body.startsAt || body.startAt || null,
        status: String(body.status || '').trim(),
        statusLabel: formatMatcherinoStatusLabel(body.status),
        organizerName: sanitizeMatcherinoPlainText(
            organizer?.displayName || organizer?.userName || organizer?.name,
            { maxLength: 120 }
        ),
        organizerAvatarUrl: isUsableMatcherinoBannerUrl(organizer?.avatar) ? String(organizer.avatar).trim() : null,
        stretchGoals: parseMatcherinoStretchGoals(body),
        contributorCount: Number.isFinite(Number(body.donorCount)) ? Number(body.donorCount) : supporters.length,
        hideCrowdfunding: body?.meta?.hideCrowdfunding === true,
        participantsOnMatcherino: null
    };
};

const parseMatcherinoApiResponse = async (response) => {
    if (!response.ok) {
        return { ok: false, reason: 'http_error', status: response.status };
    }

    let payload;
    try {
        payload = await response.json();
    } catch {
        return { ok: false, reason: 'invalid_payload' };
    }

    if (payload?.status === 404 || payload?.body == null) {
        return { ok: false, reason: 'not_found', status: 404 };
    }

    return parseMatcherinoBountyPayload(payload);
};

export const clearMatcherinoBountyCache = () => {
    bountyCache.clear();
    if (typeof sessionStorage === 'undefined') {
        return;
    }

    try {
        const keysToRemove = [];
        for (let index = 0; index < sessionStorage.length; index += 1) {
            const key = sessionStorage.key(index);
            if (key && key.startsWith(SESSION_CACHE_PREFIX)) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach((key) => sessionStorage.removeItem(key));
    } catch {
        // Ignore storage errors in tests / private mode.
    }
};

export const fetchMatcherinoBountyById = async (bountyId, { fetchFn = fetch, ttlMs = BOUNTY_CACHE_TTL_MS } = {}) => {
    const id = String(bountyId || '').trim();
    if (!id) {
        return { ok: false, reason: 'missing_id' };
    }

    const cached = readCachedBounty(id, ttlMs);
    if (cached) {
        return cached;
    }

    try {
        const response = await fetchFn(`${resolveMatcherinoApiUrl(MATCHERINO_BOUNTY_API)}?id=${encodeURIComponent(id)}`);
        const parsed = await parseMatcherinoApiResponse(response);
        if (parsed.ok) {
            writeCachedBounty(id, parsed, ttlMs);
        }
        return parsed;
    } catch {
        return { ok: false, reason: 'network_error' };
    }
};

export const fetchMatcherinoBountyByPageUrl = async (
    pageUrl,
    { fetchFn = fetch, ttlMs = BOUNTY_CACHE_TTL_MS } = {}
) => {
    const normalized = normalizeMatcherinoUrl(pageUrl);
    if (!normalized) {
        return { ok: false, reason: 'invalid_url' };
    }

    const cacheKey = `url:${normalized}`;
    const cached = readCachedBounty(cacheKey, ttlMs);
    if (cached) {
        return cached;
    }

    try {
        const response = await fetchFn(
            `${resolveMatcherinoApiUrl(MATCHERINO_BOUNTY_FIND_URL_API)}?url=${encodeURIComponent(normalized)}`
        );
        const parsed = await parseMatcherinoApiResponse(response);
        if (parsed.ok) {
            writeCachedBounty(parsed.bountyId || cacheKey, parsed, ttlMs);
            if (parsed.bountyId) {
                writeCachedBounty(cacheKey, parsed, ttlMs);
            }
        }
        return parsed;
    } catch {
        return { ok: false, reason: 'network_error' };
    }
};

export const fetchMatcherinoTransactionsByBountyId = async (bountyId, { fetchFn = fetch } = {}) => {
    const id = String(bountyId || '').trim();
    if (!id) {
        return [];
    }

    try {
        const response = await fetchFn(
            `${resolveMatcherinoApiUrl(MATCHERINO_TRANSACTIONS_LIST_API)}?bountyId=${encodeURIComponent(id)}`
        );
        if (!response.ok) {
            return [];
        }
        const payload = await response.json();
        const rows = payload?.body ?? payload?.transactions ?? payload;
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
};

export const fetchMatcherinoParticipantsByBountyId = async (bountyId, { fetchFn = fetch } = {}) => {
    const id = String(bountyId || '').trim();
    if (!id) {
        return [];
    }

    try {
        const response = await fetchFn(
            `${resolveMatcherinoApiUrl(MATCHERINO_PARTICIPANTS_LIST_API)}?bountyId=${encodeURIComponent(id)}`
        );
        if (!response.ok) {
            return [];
        }
        const payload = await response.json();
        const rows = payload?.body ?? payload?.participants ?? payload;
        return Array.isArray(rows) ? rows : [];
    } catch {
        return [];
    }
};

export const fetchMatcherinoBountyByUrl = async (rawUrl, options = {}) => {
    const bountyId = extractMatcherinoBountyId(rawUrl);
    if (bountyId) {
        return fetchMatcherinoBountyById(bountyId, options);
    }

    return fetchMatcherinoBountyByPageUrl(rawUrl, options);
};

export const fetchMatcherinoEventDetailsByUrl = async (rawUrl, options = {}) => {
    const live = await fetchMatcherinoBountyByUrl(rawUrl, options);
    if (!live.ok) {
        return live;
    }

    let supporters = live.supporters || [];
    if (supporters.length === 0 && live.bountyId) {
        const transactions = await fetchMatcherinoTransactionsByBountyId(live.bountyId, options);
        supporters = mapMatcherinoTransactionsToSupporters(transactions);
    }

    let participantsOnMatcherino = live.participantsOnMatcherino;
    if (participantsOnMatcherino == null && live.bountyId) {
        const participants = await fetchMatcherinoParticipantsByBountyId(live.bountyId, options);
        if (participants.length > 0) {
            participantsOnMatcherino = participants.length;
        }
    }

    return {
        ...live,
        supporters,
        contributorCount: Math.max(live.contributorCount || 0, supporters.length),
        participantsOnMatcherino
    };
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
/**
 * Mock Matcherino cup (4-player kick-off): no Matcherino HTTP calls.
 * Documents the flow to manually verify on staging/prod before merging host-monetization.
 */

import {
    canCreateTournamentWithEntitlements,
    getRequiredTierForTournamentConfig,
    HOST_PLAN_TIER_IDS
} from '../config/hostPlans';
import {
    buildParticipantRegistrationFields,
    countConfirmedBracketParticipants,
    countPendingBracketParticipants,
    PARTICIPANT_STATUS,
    partitionTournamentRosterEntries,
    tournamentRequiresHostConfirmation
} from '../utils/tournamentParticipantStatus';
import {
    getBracketGenerationPlayerList,
    validateBracketStartRoster
} from '../utils/tournamentBracketRoster';
import { normalizeMatcherinoUrl } from '../utils/matcherino';

const MOCK_MATCHERINO_URL = 'https://matcherino.com/tournaments/999001';
const FOUR_PLAYER_MATCHERINO_CUP = Object.freeze({
    name: 'Mock Matcherino 4-player smoke',
    type: 'kick-off',
    maxPlayers: 4,
    matcherinoUrl: MOCK_MATCHERINO_URL,
    status: 'Registration Started',
    isPublic: true
});

const PLAYER_NICKS = ['AlphaCup', 'BravoCup', 'CharlieCup', 'DeltaCup'];

const simulateSelfRegistration = (tournament, nick, registeredAt) => ({
    name: nick,
    stars: 3,
    ratings: '1500.00',
    ...buildParticipantRegistrationFields(tournament, { privilegedRegistration: false }),
    registeredAt
});

const simulateHostConfirm = (player) => ({
    ...player,
    status: PARTICIPANT_STATUS.CONFIRMED
});

describe('mock Matcherino four-player cup (pre-merge smoke)', () => {
    test('Matcherino URL is normalized and enables host confirmation / waitlist', () => {
        expect(normalizeMatcherinoUrl(MOCK_MATCHERINO_URL)).toBe(MOCK_MATCHERINO_URL);
        expect(tournamentRequiresHostConfirmation(FOUR_PLAYER_MATCHERINO_CUP)).toBe(true);
    });

    test('non-admin needs All-Access tier (or pass) to create this cup configuration', () => {
        const config = {
            maxPlayers: 4,
            type: 'kick-off',
            matcherinoUrl: MOCK_MATCHERINO_URL,
            loserBracket: false
        };
        expect(getRequiredTierForTournamentConfig(config)).toBe(HOST_PLAN_TIER_IDS.ALL_ACCESS_20);
        expect(canCreateTournamentWithEntitlements(null, config, false).allowed).toBe(false);
        expect(
            canCreateTournamentWithEntitlements(
                { passes: { standard_10: 0, all_access_20: 1 } },
                config,
                false
            ).allowed
        ).toBe(true);
    });

    test('four self-registrations stay pending until host confirms', () => {
        const baseTime = Date.parse('2026-06-01T12:00:00.000Z');
        const players = {};

        PLAYER_NICKS.forEach((nick, index) => {
            players[`p${index}`] = simulateSelfRegistration(
                FOUR_PLAYER_MATCHERINO_CUP,
                nick,
                new Date(baseTime + index * 60_000).toISOString()
            );
        });

        expect(countPendingBracketParticipants(players)).toBe(4);
        expect(countConfirmedBracketParticipants(players)).toBe(0);
        expect(getBracketGenerationPlayerList(players)).toHaveLength(0);

        const startBlocked = validateBracketStartRoster(FOUR_PLAYER_MATCHERINO_CUP, players);
        expect(startBlocked.valid).toBe(false);
        expect(startBlocked.message).toMatch(/waitlist/i);

        const { pending, confirmed } = partitionTournamentRosterEntries(players);
        expect(pending).toHaveLength(4);
        expect(confirmed).toHaveLength(0);
        expect(pending.map(([, p]) => p.name)).toEqual(PLAYER_NICKS);
    });

    test('after host confirms all four, kick-off bracket can start', () => {
        const players = Object.fromEntries(
            PLAYER_NICKS.map((nick, index) => [
                `p${index}`,
                simulateHostConfirm(
                    simulateSelfRegistration(
                        FOUR_PLAYER_MATCHERINO_CUP,
                        nick,
                        new Date(Date.parse('2026-06-01T12:00:00.000Z') + index * 60_000).toISOString()
                    )
                )
            ])
        );

        expect(countConfirmedBracketParticipants(players)).toBe(4);
        expect(countPendingBracketParticipants(players)).toBe(0);
        expect(getBracketGenerationPlayerList(players).map((p) => p.name).sort()).toEqual(
            [...PLAYER_NICKS].sort()
        );

        const startOk = validateBracketStartRoster(FOUR_PLAYER_MATCHERINO_CUP, players);
        expect(startOk.valid).toBe(true);
    });

    test('host-added players on Matcherino cup are confirmed immediately', () => {
        const fields = buildParticipantRegistrationFields(FOUR_PLAYER_MATCHERINO_CUP, {
            privilegedRegistration: true
        });
        expect(fields.status).toBe(PARTICIPANT_STATUS.CONFIRMED);
    });
});
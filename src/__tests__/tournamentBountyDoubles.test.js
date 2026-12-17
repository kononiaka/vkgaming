import {
    applyBountyClaimOnMatchFinish,
    bracketSideClaimedBounty,
    formatBountyKickoffTooltip,
    isBountyModeEnabled
} from '../utils/tournamentBounty';
import {
    buildDoublesTeamRegistrationFields,
    getDoublesMemberNicknames,
    isDoublesTournament,
    normalizeTeamFormat
} from '../utils/tournamentDoubles';
import { buildGazetteFacts } from '../utils/gazette';
import { canLeaveTournament, canManageBountyTargets } from '../api/tournamentRegistration';

describe('bounty target window', () => {
    test('hosts can mark bosses after registration closes but before start', () => {
        const cup = { status: 'Registration finished!' };
        expect(canLeaveTournament(cup)).toBe(false);
        expect(canManageBountyTargets(cup)).toBe(true);
    });

    test('bounty edits lock once the cup has started', () => {
        expect(canManageBountyTargets({ status: 'Started!' })).toBe(false);
    });
});

describe('tournament bounty mode', () => {
    const tournament = { id: 'cup-1', bountyMode: true, isPublic: true, status: 'Started!' };
    const players = {
        a: { name: 'Hunter', isBossTarget: false },
        b: { name: 'BossPlayer', isBossTarget: true, bountyLabel: '$10 Bounty' }
    };

    test('formatBountyKickoffTooltip prefers per-boss label then cup pool', () => {
        expect(formatBountyKickoffTooltip({ bountyLabel: '$15 Bounty' }, {})).toBe('$15 Bounty');
        expect(formatBountyKickoffTooltip({ bountyLabel: '10 Bounty' }, {})).toBe('$10 Bounty');
        expect(formatBountyKickoffTooltip({ isBossTarget: true }, { communityFundingUsd: 25 })).toBe(
            'Kick-off bounty: $25.0'
        );
    });

    test('detects bounty mode flag', () => {
        expect(isBountyModeEnabled(tournament)).toBe(true);
        expect(isBountyModeEnabled({})).toBe(false);
    });

    test('records bounty claim when boss loses', () => {
        const pair = {
            team1: 'Hunter',
            team2: 'BossPlayer',
            winner: 'Hunter',
            gameStatus: 'Processed'
        };
        const fields = applyBountyClaimOnMatchFinish(tournament, pair, players);
        expect(fields.bountyClaimed).toBe(true);
        expect(fields.bountyClaimedFrom).toBe('BossPlayer');
        expect(fields.bountyClaimLabel).toBe('$10 Bounty');
        expect(bracketSideClaimedBounty({ ...pair, ...fields }, 'Hunter')).toBe(true);
    });

    test('ignores non-boss elimination', () => {
        const pair = { team1: 'Alpha', team2: 'Beta', winner: 'Alpha' };
        const playersNoBoss = {
            a: { name: 'Alpha' },
            b: { name: 'Beta' }
        };
        expect(applyBountyClaimOnMatchFinish(tournament, pair, playersNoBoss)).toEqual({});
    });
});

describe('2v2 doubles format', () => {
    test('normalizes team format', () => {
        expect(normalizeTeamFormat('2v2')).toBe('2v2');
        expect(normalizeTeamFormat(undefined)).toBe('1v1');
    });

    test('builds team registration payload', () => {
        const fields = buildDoublesTeamRegistrationFields('Fire Squad', 'PartnerNick', 'Captain');
        expect(fields.name).toBe('Fire Squad');
        expect(getDoublesMemberNicknames(fields)).toEqual(['Captain', 'PartnerNick']);
        expect(isDoublesTournament({ teamFormat: '2v2' })).toBe(true);
    });
});

describe('gazette bounty headline', () => {
    test('includes bounty takedown in facts', () => {
        const facts = buildGazetteFacts({
            t1: {
                id: 't1',
                name: 'Headhunter Cup',
                isPublic: true,
                status: 'Started!',
                bountyMode: true,
                players: {
                    h: { name: 'Slayer' },
                    b: { name: 'Target', isBossTarget: true, bountyLabel: 'Boss Target' }
                },
                bracket: {
                    playoffPairs: [
                        [
                            {
                                team1: 'Slayer',
                                team2: 'Target',
                                winner: 'Slayer',
                                bountyClaimed: true,
                                bountyClaimedFrom: 'Target',
                                bountyClaimLabel: 'Boss Target',
                                gameStatus: 'Processed',
                                games: [{ gameWinner: 'Slayer' }]
                            }
                        ]
                    ]
                }
            }
        });
        const bountyEvent = facts.events.find((event) => event.kind === 'bounty');
        expect(bountyEvent).toBeTruthy();
        expect(bountyEvent.hunter).toBe('Slayer');
        expect(bountyEvent.boss).toBe('Target');
    });
});

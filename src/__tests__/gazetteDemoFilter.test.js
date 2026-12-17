import { buildGazetteFacts } from '../utils/gazette';
import { filterGazetteFactsForLiveAudience, filterGazetteIssueForLiveAudience } from '../utils/gazetteDemoFilter';

describe('gazetteDemoFilter', () => {
    test('filters demo cup events from facts in live audience mode', () => {
        const facts = buildGazetteFacts({
            smoke: {
                name: 'Pre-release tournament',
                status: 'Started!',
                isPublic: true,
                players: { a: { name: 'Chester (demo)' } },
                bracket: { playoffPairs: [] }
            },
            real: {
                name: 'Winter Kick-off',
                status: 'Registration Started',
                isPublic: true,
                players: { b: { name: 'Imrael' } },
                bracket: { playoffPairs: [] }
            }
        });

        const filtered = filterGazetteFactsForLiveAudience(facts, false);
        expect(filtered.cups.every((cup) => cup.name !== 'Pre-release tournament')).toBe(true);
        expect(filtered.cups.some((cup) => cup.name === 'Winter Kick-off')).toBe(true);
    });

    test('drops demo headline issues', () => {
        const issue = filterGazetteIssueForLiveAudience(
            {
                headline: 'Condor_Awful (demo) upsets Chester (demo)',
                body: 'Smoke test',
                winnerName: 'Condor_Awful (demo)',
                loserName: 'Chester (demo)'
            },
            false
        );
        expect(issue).toBeNull();
    });
});

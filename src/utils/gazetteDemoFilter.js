import { isDemoGazetteEvent, isDemoGazetteIssue } from './tournamentDemo';

export const filterGazetteFactsForLiveAudience = (facts, includeDemo) => {
    if (includeDemo || !facts) {
        return facts;
    }

    const events = (facts.events || []).filter((event) => !isDemoGazetteEvent(event));
    const cups = (facts.cups || []).filter((cup) => !isDemoGazetteEvent({ cup }));
    const lead = events[0] || null;

    return {
        ...facts,
        events,
        cups,
        cupCount: cups.length,
        cup: lead?.cup || cups[0] || null,
        event: lead,
        story: lead?.kind || 'idle'
    };
};

export const filterGazetteIssuesForLiveAudience = (issues, includeDemo) => {
    if (includeDemo || !issues?.length) {
        return issues || [];
    }
    return issues.filter((issue) => !isDemoGazetteIssue(issue));
};

export const filterGazetteIssueForLiveAudience = (issue, includeDemo) => {
    if (includeDemo || !issue) {
        return issue;
    }
    return isDemoGazetteIssue(issue) ? null : issue;
};

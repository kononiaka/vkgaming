import {
    bracketSideClaimedBounty,
    getBossBountyLabel,
    isBossParticipant,
    resolveBracketSideBoss
} from '../../../utils/tournamentBounty';
import { formatDoublesRosterLine, getDoublesMemberNicknames, isDoublesTournament } from '../../../utils/tournamentDoubles';
import classes from './TournamentCompetitiveBadges.module.css';

export const BountyBossBadge = ({ label }) => (
    <span className={classes.bountyBoss} title={label || 'Headhunter target'}>
        🎯 Bounty
    </span>
);

/** Compact marker overlaid on bracket player portrait (hover shows kick-off / bounty value). */
export const BountyPortraitMarker = ({ title }) => (
    <span
        className={`${classes.bountyPortraitMarker} bounty-portrait-marker`}
        title={title || 'Headhunter bounty'}
        aria-label={title || 'Bounty target'}
    >
        🎯
    </span>
);

export const BountyClaimedBadge = () => (
    <span className={classes.bountyClaimed} title="Headhunter bounty claimed">
        BOUNTY CLAIMED
    </span>
);

export const DoublesMembersLine = ({ player, tournament }) => {
    if (!isDoublesTournament(tournament)) {
        return null;
    }
    const members = getDoublesMemberNicknames(player);
    if (members.length < 2) {
        return null;
    }
    return <span className={classes.doublesMembers}>{members.join(' · ')}</span>;
};

export const BracketCompetitiveBadges = ({ pair, bracketName }) => {
    if (!bracketSideClaimedBounty(pair, bracketName)) {
        return null;
    }

    return (
        <span className={classes.badgeRow}>
            <BountyClaimedBadge />
        </span>
    );
};

export const MatchCenterSideLabel = ({ playersObj, bracketName, pair }) => {
    const entry = Object.values(playersObj || {}).find((p) => p?.name === bracketName);
    const line = entry ? formatDoublesRosterLine(entry) : bracketName;
    const boss = resolveBracketSideBoss(playersObj, bracketName);

    return (
        <span className={classes.matchCenterSide}>
            <span className={classes.matchCenterPrimary}>{line}</span>
            <span className={classes.badgeRow}>
                {boss ? <BountyBossBadge label={boss.label} /> : null}
                <BracketCompetitiveBadges pair={pair} bracketName={bracketName} />
            </span>
        </span>
    );
};
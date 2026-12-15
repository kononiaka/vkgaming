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

export const BracketCompetitiveBadges = ({ tournament, playersObj, pair, bracketName, playerEntry }) => {
    const boss =
        playerEntry && isBossParticipant(playerEntry)
            ? { label: getBossBountyLabel(playerEntry) }
            : resolveBracketSideBoss(playersObj, bracketName);

    return (
        <span className={classes.badgeRow}>
            {boss ? <BountyBossBadge label={boss.label} /> : null}
            {bracketSideClaimedBounty(pair, bracketName) ? <BountyClaimedBadge /> : null}
        </span>
    );
};

export const MatchCenterSideLabel = ({ tournament, playersObj, bracketName, pair }) => {
    const entry = Object.values(playersObj || {}).find((p) => p?.name === bracketName);
    const line = entry ? formatDoublesRosterLine(entry) : bracketName;

    return (
        <span className={classes.matchCenterSide}>
            <span className={classes.matchCenterPrimary}>{line}</span>
            <BracketCompetitiveBadges
                tournament={tournament}
                playersObj={playersObj}
                pair={pair}
                bracketName={bracketName}
                playerEntry={entry}
            />
        </span>
    );
};
import {
    MATCHERINO_NON_CUSTODIAL_PAYOUT_NOTE,
    MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE
} from './matcherinoComplianceCopy';
import classes from './MatcherinoPrizePoolLinkBanner.module.css';

const MatcherinoPrizePoolLinkBanner = ({ href, className = '' }) => {
    const url = String(href || '').trim();
    if (!url) {
        return null;
    }

    return (
        <div className={[classes.banner, className].filter(Boolean).join(' ')}>
            <p className={classes.note}>{MATCHERINO_NON_CUSTODIAL_PAYOUT_NOTE}</p>
            <p className={classes.note}>{MATCHERINO_PLAYER_PAYOUT_ACCOUNT_NOTE}</p>
            <a className={classes.linkBtn} href={url} target="_blank" rel="noopener noreferrer">
                Open Matcherino Prize Pool Page ↗
            </a>
        </div>
    );
};

export default MatcherinoPrizePoolLinkBanner;

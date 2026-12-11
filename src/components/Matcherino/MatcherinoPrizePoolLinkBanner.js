import classes from './MatcherinoPrizePoolLinkBanner.module.css';

const MatcherinoPrizePoolLinkBanner = ({ href, className = '' }) => {
    const url = String(href || '').trim();
    if (!url) {
        return null;
    }

    return (
        <div className={[classes.banner, className].filter(Boolean).join(' ')}>
            <p className={classes.note}>
                Prize pool contributions and payouts are handled externally on Matcherino, not on KonoPlay.
            </p>
            <a className={classes.linkBtn} href={url} target="_blank" rel="noopener noreferrer">
                Open Matcherino Prize Pool Page
            </a>
        </div>
    );
};

export default MatcherinoPrizePoolLinkBanner;
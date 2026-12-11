import { useState } from 'react';
import { Link } from 'react-router-dom';
import classes from './PrizePoolPanel.module.css';

const PrizePoolPanelItem = ({ entry }) => {
    const [bannerHidden, setBannerHidden] = useState(false);
    const bannerUrl = entry.matcherinoBannerUrl;
    const showBanner = Boolean(bannerUrl) && !bannerHidden;
    const matcherinoTitle = String(entry.matcherinoEventTitle || '').trim();
    const cupName = entry.name || 'Live tournament';
    const showMatcherinoTitle =
        matcherinoTitle.length > 0 && matcherinoTitle.toLowerCase() !== cupName.toLowerCase();

    return (
        <article className={classes.item}>
            {showBanner ? (
                <div className={classes.mediaFrame}>
                    <img
                        className={classes.mediaImage}
                        src={bannerUrl}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        onError={() => setBannerHidden(true)}
                    />
                </div>
            ) : null}

            <div className={classes.itemBody}>
                <div className={classes.itemHeader}>
                    <div className={classes.titleBlock}>
                        <span className={classes.cupEyebrow}>KonoPlay cup</span>
                        <h3 className={classes.itemName}>
                            <Link to={entry.tournamentLink} className={classes.itemLink}>
                                {cupName}
                            </Link>
                        </h3>
                        {showMatcherinoTitle ? (
                            <p className={classes.matcherinoEventTitle}>
                                <span className={classes.matcherinoEventLabel}>Matcherino</span>
                                {matcherinoTitle}
                            </p>
                        ) : null}
                    </div>
                    <span className={classes.statusBadge}>{entry.statusLabel}</span>
                </div>

                <div className={classes.progressBlock}>
                    <div
                        className={classes.progressTrack}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={entry.progressPct}
                        aria-label={`Prize pool progress for ${cupName}`}
                    >
                        <div className={classes.progressFill} style={{ width: `${entry.progressPct}%` }} />
                        <span className={classes.progressLabel}>{entry.collectedLabel}</span>
                    </div>
                </div>

                {Array.isArray(entry.recentFunding) && entry.recentFunding.length > 0 ? (
                    <ul className={classes.recentFundingList} aria-label={`Recent funding for ${cupName}`}>
                        {entry.recentFunding.map((gift) => (
                            <li key={gift.id} className={classes.recentFundingItem}>
                                <span className={classes.recentFundingAmt}>{gift.amountLabel}</span>
                                <span className={classes.recentFundingMeta}>
                                    <span className={classes.recentFundingDetail}>{gift.detail}</span>
                                    {gift.whenLabel ? (
                                        <span className={classes.recentFundingWhen}>{gift.whenLabel}</span>
                                    ) : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>
        </article>
    );
};

export default PrizePoolPanelItem;
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../i18n/locale-context';
import { formatPrizePoolAmount } from '../../utils/prizePoolData';
import classes from './PrizePoolPanel.module.css';

const FUNDING_PREVIEW_LIMIT = 4;

const PrizePoolPanelItem = ({ entry }) => {
    const { t } = useLocale();
    const [bannerHidden, setBannerHidden] = useState(false);
    const bannerUrl = entry.matcherinoBannerUrl;
    const showBanner = Boolean(bannerUrl) && !bannerHidden;
    const matcherinoTitle = String(entry.matcherinoEventTitle || '').trim();
    const cupName = entry.name || 'Live tournament';
    const showMatcherinoTitle = matcherinoTitle.length > 0 && matcherinoTitle.toLowerCase() !== cupName.toLowerCase();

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
                    <span className={classes.statusBadge}>
                        {entry.status === 'Started!' ? t('status.live') : t('status.registration')}
                    </span>
                </div>

                {entry.playersLabel || (entry.placementPrizes && entry.placementPrizes.length > 0) ? (
                    <div className={classes.itemMeta}>
                        {entry.playersLabel ? (
                            <span className={classes.metaChip}>
                                {t('card.participants')}: {entry.playersLabel}
                            </span>
                        ) : null}
                        {entry.placementPrizes && entry.placementPrizes.length > 0 ? (
                            <span className={classes.metaChip}>
                                {t('prizePool.placement')}:{' '}
                                {entry.placementPrizes
                                    .map((row) => `${row.shortLabel} ${formatPrizePoolAmount(row.amountUsd)}`)
                                    .join(' · ')}
                            </span>
                        ) : null}
                    </div>
                ) : null}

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

                <div className={classes.itemActions}>
                    {entry.status === 'Started!' && entry.bracketLink ? (
                        <Link to={entry.bracketLink} className={classes.itemActionLink}>
                            {t('prizePool.openBracket')}
                        </Link>
                    ) : null}
                    {entry.matcherinoUrl ? (
                        <a
                            href={entry.matcherinoUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className={classes.itemActionLink}
                        >
                            {t('prizePool.fundMatcherino')}
                        </a>
                    ) : null}
                </div>

                {Array.isArray(entry.recentFunding) && entry.recentFunding.length > 0 ? (
                    <div className={classes.supportersBlock}>
                        <p className={classes.supportersTitle}>{t('prizePool.recentSupport')}</p>
                        <ul className={classes.recentFundingList} aria-label={t('prizePool.recentSupport')}>
                        {entry.recentFunding.slice(0, FUNDING_PREVIEW_LIMIT).map((gift) => (
                            <li key={gift.id} className={classes.recentFundingItem}>
                                <span className={classes.recentFundingAmt}>{gift.amountLabel}</span>
                                <span className={classes.recentFundingMeta}>
                                    <span className={classes.recentFundingDetail}>{gift.detail}</span>
                                    {gift.whenLabel ? (
                                        <span className={classes.recentFundingWhen}>{gift.whenLabel}</span>
                                    ) : null}
                                    {gift.message ? (
                                        <span className={classes.recentFundingMessage}>{gift.message}</span>
                                    ) : null}
                                </span>
                            </li>
                        ))}
                        </ul>
                    </div>
                ) : null}
            </div>
        </article>
    );
};

export default PrizePoolPanelItem;

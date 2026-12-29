import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchGazetteCurrent, fetchGazetteFacts } from '../../api/gazette';
import { useIncludeDemoContent } from '../../context/demo-view-mode-context';
import { useLocale } from '../../i18n/locale-context';
import {
    filterGazetteFactsForLiveAudience,
    filterGazetteIssueForLiveAudience
} from '../../utils/gazetteDemoFilter';
import {
    frontPageGazetteIssue,
    isGazetteTickerCopy,
    resolveGazetteIssue
} from '../../utils/gazette';
import classes from './GazetteHomeDigest.module.css';

const GazetteHomeDigest = () => {
    const { locale, t } = useLocale();
    const includeDemo = useIncludeDemoContent();
    const [issue, setIssue] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setLoading(true);
            try {
                const [current, facts] = await Promise.all([
                    fetchGazetteCurrent(),
                    fetchGazetteFacts({ locale })
                ]);
                if (cancelled) {
                    return;
                }
                const filteredCurrent = filterGazetteIssueForLiveAudience(current, includeDemo);
                const filteredFacts = filterGazetteFactsForLiveAudience(facts, includeDemo);
                const published =
                    filteredCurrent && !isGazetteTickerCopy(filteredCurrent) ? filteredCurrent : null;
                const frontPage = frontPageGazetteIssue(published, filteredFacts);
                const resolved = resolveGazetteIssue(frontPage || published, filteredFacts, new Date(), locale);
                setIssue(resolved);
            } catch {
                if (!cancelled) {
                    setIssue(null);
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [includeDemo, locale]);

    if (loading) {
        return null;
    }

    return (
        <section className={classes.wrap} aria-labelledby="home-gazette-digest-title">
            <p className={classes.kicker}>{t('home.gazette.chronicle')}</p>
            {issue ? (
                <>
                    <h2 id="home-gazette-digest-title" className={classes.headline}>
                        {issue.headline}
                    </h2>
                    <p className={classes.body}>{issue.body}</p>
                    <Link
                        to={issue.href || '/gazette'}
                        className={classes.link}
                    >
                        {t('home.gazette.readFull')} →
                    </Link>
                </>
            ) : (
                <>
                    <h2 id="home-gazette-digest-title" className={classes.headlineMuted}>
                        {t('liveAudience.gazetteHome.title')}
                    </h2>
                    <p className={classes.body}>{t('liveAudience.gazetteHome.body')}</p>
                    <Link to="/gazette" className={classes.link}>
                        {t('home.gazette.archive')} →
                    </Link>
                </>
            )}
        </section>
    );
};

export default GazetteHomeDigest;
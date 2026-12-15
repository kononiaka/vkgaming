import React, { useId, useState } from 'react';
import { buildHotaMatchRegulationsView } from '../../../utils/hotaTemplatePresets';
import classes from './HotaMatchRegulations.module.css';

const RegulationsGrid = ({ view }) => (
    <dl className={classes.grid}>
        {view.templateLabel ? (
            <>
                <dt>Template</dt>
                <dd>{view.templateLabel}</dd>
            </>
        ) : null}
        {view.turnTimer ? (
            <>
                <dt>Chess timer</dt>
                <dd>{view.turnTimer}</dd>
            </>
        ) : null}
        {view.restartRule ? (
            <>
                <dt>Restarts</dt>
                <dd>
                    <span className={classes.restartCode}>{view.restartRule}</span>
                    <span className={classes.restartHint}>{view.restartLabel}</span>
                </dd>
            </>
        ) : null}
        <>
            <dt>Castle rules</dt>
            <dd>{view.castleLabel}</dd>
        </>
    </dl>
);

/**
 * @param {{ tournament?: object | null, compact?: boolean, className?: string }} props
 */
const HotaMatchRegulations = ({ tournament = null, compact = false, className = '' }) => {
    const view = buildHotaMatchRegulationsView(tournament);
    const [open, setOpen] = useState(false);
    const panelId = useId();

    if (!view) {
        return null;
    }

    const summaryParts = [
        view.templateLabel,
        view.turnTimer ? `⏱ ${view.turnTimer}` : null,
        view.restartRule ? `↻ ${view.restartRule}` : null,
        view.castleLabel
    ].filter(Boolean);

    if (compact) {
        return (
            <div className={`${classes.bar} ${classes.barCompact} ${className}`.trim()}>
                <span className={classes.barTitle}>Match regulations</span>
                <span className={classes.barSummary}>{summaryParts.join(' · ')}</span>
            </div>
        );
    }

    const toggle = (
        <button
            type="button"
            className={`${classes.toggle} ${open ? classes.toggleOpen : ''}`}
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen((prev) => !prev)}
        >
            <span className={classes.toggleLabel}>Match regulations</span>
            <span className={classes.toggleSummary}>{summaryParts.join(' · ')}</span>
            <span className={classes.chevron} aria-hidden="true">
                {open ? '▲' : '▼'}
            </span>
        </button>
    );

    return (
        <div className={`${classes.block} ${className}`.trim()}>
            {toggle}
            {open ? (
                <div id={panelId} className={classes.body}>
                    <RegulationsGrid view={view} />
                    {view.rulesSummary ? <p className={classes.rulesText}>{view.rulesSummary}</p> : null}
                </div>
            ) : null}
        </div>
    );
};

export default HotaMatchRegulations;

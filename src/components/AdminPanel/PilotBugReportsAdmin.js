import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
    fetchPilotBugReportsForAdmin,
    updatePilotBugReportStatus
} from '../../api/pilotBugReports';
import AuthContext from '../../store/auth-context';
import {
    formatPilotBugReportClipboard,
    PILOT_BUG_REPORT_STATUSES
} from '../../utils/pilotBugReport';

import classes from './PilotBugReportsAdmin.module.css';

const STATUS_LABELS = {
    new: 'New',
    triaged: 'Triaged',
    fixed: 'Fixed',
    wontfix: "Won't fix"
};

const PilotBugReportsAdmin = () => {
    const authCtx = useContext(AuthContext);
    const [reportsById, setReportsById] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [tournamentFilter, setTournamentFilter] = useState('');
    const [busyId, setBusyId] = useState('');
    const [copyHint, setCopyHint] = useState('');

    const loadReports = useCallback(async () => {
        setError('');
        setLoading(true);
        try {
            const data = await fetchPilotBugReportsForAdmin();
            setReportsById(data);
        } catch (loadError) {
            setError(loadError.message || 'Could not load pilot bug reports.');
            setReportsById({});
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (authCtx.isAdmin) {
            loadReports();
        }
    }, [authCtx.isAdmin, loadReports]);

    const sortedReports = useMemo(() => {
        const entries = Object.entries(reportsById || {}).map(([id, report]) => ({ id, report }));
        entries.sort((a, b) => (b.report?.createdAt || 0) - (a.report?.createdAt || 0));
        return entries;
    }, [reportsById]);

    const filteredReports = useMemo(() => {
        const tournamentNeedle = tournamentFilter.trim().toLowerCase();
        return sortedReports.filter(({ report }) => {
            if (statusFilter !== 'all' && report.status !== statusFilter) {
                return false;
            }
            if (tournamentNeedle) {
                const tid = String(report.tournamentId || '').toLowerCase();
                if (!tid.includes(tournamentNeedle)) {
                    return false;
                }
            }
            return true;
        });
    }, [sortedReports, statusFilter, tournamentFilter]);

    const handleCopy = async (reportId, report) => {
        const text = formatPilotBugReportClipboard(reportId, report);
        try {
            await navigator.clipboard.writeText(text);
            setCopyHint(`Copied ${reportId}`);
            window.setTimeout(() => setCopyHint(''), 2500);
        } catch {
            setCopyHint('Copy failed');
        }
    };

    const handleStatusChange = async (reportId, report, status) => {
        setBusyId(reportId);
        setError('');
        try {
            await updatePilotBugReportStatus(reportId, report, status);
            setReportsById((prev) => ({
                ...(prev || {}),
                [reportId]: { ...report, status }
            }));
        } catch (statusError) {
            setError(statusError.message || 'Could not update status.');
        } finally {
            setBusyId('');
        }
    };

    if (!authCtx.isAdmin) {
        return (
            <div className={classes.wrapper}>
                <p className={classes.error}>Admin access required.</p>
                <Link to="/profile">Back to profile</Link>
            </div>
        );
    }

    return (
        <div className={`${classes.wrapper} data-page`}>
            <header className={classes.header}>
                <h1 className={classes.title}>Pilot bug reports</h1>
                <p className={classes.subtitle}>
                    HotA pilot / Season 0 in-tournament reports from <code>pilotBugReports</code>.
                </p>
            </header>

            <div className={classes.filters}>
                <label className={classes.field}>
                    <span className={classes.label}>Status</span>
                    <select
                        className={classes.select}
                        value={statusFilter}
                        onChange={(event) => setStatusFilter(event.target.value)}
                    >
                        <option value="all">All</option>
                        {PILOT_BUG_REPORT_STATUSES.map((status) => (
                            <option key={status} value={status}>
                                {STATUS_LABELS[status]}
                            </option>
                        ))}
                    </select>
                </label>
                <label className={classes.field}>
                    <span className={classes.label}>Tournament ID</span>
                    <input
                        className={classes.input}
                        value={tournamentFilter}
                        onChange={(event) => setTournamentFilter(event.target.value)}
                        placeholder="Filter by cup id…"
                    />
                </label>
                <button type="button" className={classes.btn} onClick={loadReports} disabled={loading}>
                    Refresh
                </button>
            </div>

            {copyHint ? <p className={classes.meta}>{copyHint}</p> : null}
            {error ? (
                <p className={classes.error} role="alert">
                    {error}
                </p>
            ) : null}

            {loading ? (
                <p className={classes.loading}>Loading reports…</p>
            ) : filteredReports.length === 0 ? (
                <p className={classes.empty}>No reports match these filters.</p>
            ) : (
                <div className={classes.list}>
                    {filteredReports.map(({ id, report }) => (
                        <article key={id} className={classes.card}>
                            <div className={classes.cardHeader}>
                                <div>
                                    <code>{id}</code>
                                    <div className={classes.meta}>
                                        {report.createdAt
                                            ? new Date(report.createdAt).toLocaleString()
                                            : 'Unknown time'}
                                        {report.route ? ` · ${report.route}` : ''}
                                    </div>
                                </div>
                                <span className={classes.statusBadge}>
                                    {STATUS_LABELS[report.status] || report.status || 'new'}
                                </span>
                            </div>
                            <p className={classes.message}>{report.message}</p>
                            <div className={classes.meta}>
                                {report.tournamentId ? `Tournament: ${report.tournamentId}` : null}
                                {report.matchId ? ` · Match: ${report.matchId}` : null}
                                {report.mode ? ` · ${report.mode}` : null}
                                {report.strictCastlePick != null
                                    ? ` · strictCastlePick: ${report.strictCastlePick}`
                                    : null}
                            </div>
                            <div className={classes.actions}>
                                <button
                                    type="button"
                                    className={classes.btn}
                                    onClick={() => handleCopy(id, report)}
                                >
                                    Copy context
                                </button>
                                {PILOT_BUG_REPORT_STATUSES.filter((s) => s !== report.status).map((status) => (
                                    <button
                                        key={status}
                                        type="button"
                                        className={status === 'fixed' ? classes.btnPrimary : classes.btn}
                                        disabled={busyId === id}
                                        onClick={() => handleStatusChange(id, report, status)}
                                    >
                                        Mark {STATUS_LABELS[status]}
                                    </button>
                                ))}
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
};

export default PilotBugReportsAdmin;
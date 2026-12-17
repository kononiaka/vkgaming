import { DEMO_VIEW_MODES } from '../../utils/tournamentDemo';
import { useDemoViewMode } from '../../context/demo-view-mode-context';
import classes from './AdminDemoViewToggle.module.css';

const AdminDemoViewToggle = () => {
    const { mode, canToggleDemoView, setDemoViewMode } = useDemoViewMode();

    if (!canToggleDemoView) {
        return null;
    }

    return (
        <div
            className={classes.toggle}
            role="group"
            aria-label="Admin view mode"
            title="LIVE hides smoke-test cups and (demo) players from the public site preview"
        >
            <button
                type="button"
                className={`${classes.segment} ${mode === DEMO_VIEW_MODES.LIVE ? classes.segmentActive : ''}`}
                aria-pressed={mode === DEMO_VIEW_MODES.LIVE}
                onClick={() => setDemoViewMode(DEMO_VIEW_MODES.LIVE)}
            >
                Live
            </button>
            <button
                type="button"
                className={`${classes.segment} ${mode === DEMO_VIEW_MODES.DEMO ? classes.segmentActive : ''}`}
                aria-pressed={mode === DEMO_VIEW_MODES.DEMO}
                onClick={() => setDemoViewMode(DEMO_VIEW_MODES.DEMO)}
            >
                Demo
            </button>
        </div>
    );
};

export default AdminDemoViewToggle;

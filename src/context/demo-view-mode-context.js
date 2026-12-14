import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import AuthContext from '../store/auth-context';
import {
    DEMO_VIEW_MODE_STORAGE_KEY,
    DEMO_VIEW_MODES,
    readStoredDemoViewMode
} from '../utils/tournamentDemo';

const DemoViewModeContext = createContext({
    mode: DEMO_VIEW_MODES.LIVE,
    includeDemo: false,
    canToggleDemoView: false,
    setDemoViewMode: () => {}
});

export const DemoViewModeProvider = ({ children }) => {
    const { isAdmin } = useContext(AuthContext);
    const [mode, setModeState] = useState(() => readStoredDemoViewMode());

    const setDemoViewMode = useCallback((nextMode) => {
        const resolved =
            nextMode === DEMO_VIEW_MODES.DEMO ? DEMO_VIEW_MODES.DEMO : DEMO_VIEW_MODES.LIVE;
        setModeState(resolved);
        try {
            window.localStorage.setItem(DEMO_VIEW_MODE_STORAGE_KEY, resolved);
        } catch {
            // ignore quota / private mode
        }
    }, []);

    const value = useMemo(() => {
        const includeDemo = Boolean(isAdmin && mode === DEMO_VIEW_MODES.DEMO);
        return {
            mode: isAdmin ? mode : DEMO_VIEW_MODES.LIVE,
            includeDemo,
            canToggleDemoView: Boolean(isAdmin),
            setDemoViewMode
        };
    }, [isAdmin, mode, setDemoViewMode]);

    return <DemoViewModeContext.Provider value={value}>{children}</DemoViewModeContext.Provider>;
};

export const useDemoViewMode = () => useContext(DemoViewModeContext);

export const useIncludeDemoContent = () => useDemoViewMode().includeDemo;
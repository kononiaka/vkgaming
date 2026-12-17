import { createContext, useContext } from 'react';

export const HostPlanModalContext = createContext({
    openHostPlanModal: () => {}
});

export function useHostPlanModal() {
    return useContext(HostPlanModalContext);
}

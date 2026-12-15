import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import HotaMatchRegulations from '../components/tournaments/homm3/HotaMatchRegulations';
import { HOTA_TEMPLATE_PRESET_IDS } from '../constants/hotaPresets';

describe('HotaMatchRegulations', () => {
    test('renders nothing when tournament has no regulations', () => {
        const { container } = render(<HotaMatchRegulations tournament={{ name: 'Legacy' }} />);
        expect(container).toBeEmptyDOMElement();
    });

    test('compact bar shows timer and restart code', () => {
        render(
            <HotaMatchRegulations
                compact
                tournament={{
                    templatePreset: HOTA_TEMPLATE_PRESET_IDS.JC_BLITZ,
                    templateName: 'Jebus Cross',
                    turnTimer: '8-4-2',
                    restartRule: '112',
                    strictCastlePick: false
                }}
            />
        );

        expect(screen.getByText(/Match regulations/i)).toBeInTheDocument();
        expect(screen.getByText(/8-4-2/)).toBeInTheDocument();
        expect(screen.getByText(/112/)).toBeInTheDocument();
        expect(screen.getByText(/Open pick/i)).toBeInTheDocument();
    });

    test('expanded toggle reveals rules summary', () => {
        render(
            <HotaMatchRegulations
                tournament={{
                    templatePreset: HOTA_TEMPLATE_PRESET_IDS.MT_JEBUS,
                    templateName: 'mt_Jebus',
                    turnTimer: '12-6-2',
                    restartRule: '111',
                    strictCastlePick: false,
                    rulesSummary: 'Red ban wheel heroes 0–3.'
                }}
            />
        );

        const toggle = screen.getByRole('button', { name: /Match regulations/i });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByText(/Red ban wheel heroes/i)).toBeInTheDocument();
        expect(screen.getByText(/Chess timer/i)).toBeInTheDocument();
    });
});

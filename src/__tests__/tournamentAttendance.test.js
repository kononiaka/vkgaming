import {
    formatAttendanceFeeLabel,
    getAttendanceFeeUsd,
    isRegistrationOpen,
    requiresAttendancePayment
} from '../utils/tournamentAttendance';

describe('tournamentAttendance', () => {
    test('detects open registration statuses', () => {
        expect(isRegistrationOpen('Registration')).toBe(true);
        expect(isRegistrationOpen('Registration Started')).toBe(true);
        expect(isRegistrationOpen('Registration finished!')).toBe(false);
    });

    test('reads configured attendance fee', () => {
        expect(getAttendanceFeeUsd({ attendanceFeeUsd: 5 })).toBe(5);
        expect(getAttendanceFeeUsd({ attendanceFeeUsd: 0 })).toBe(0);
        expect(getAttendanceFeeUsd({})).toBe(0);
    });

    test('does not gate registration on Stripe attendance payment', () => {
        expect(requiresAttendancePayment({ attendanceFeeUsd: 5 })).toBe(false);
        expect(requiresAttendancePayment({ attendanceFeeUsd: 5 }, { isAdminManagedAdd: true })).toBe(false);
    });

    test('formats attendance fee label', () => {
        expect(formatAttendanceFeeLabel(5)).toBe('$5 attendance fee');
    });
});

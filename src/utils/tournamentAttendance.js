export const OPEN_REGISTRATION_STATUSES = new Set(['Registration', 'Registration Started']);

export const isRegistrationOpen = (status) => OPEN_REGISTRATION_STATUSES.has(status);

export const getAttendanceFeeUsd = (tournament) => {
    const fee = Number(tournament?.attendanceFeeUsd);
    return Number.isFinite(fee) && fee > 0 ? fee : 0;
};

/** Stripe checkout removed — self-registration is free on-site; fees are organizer-managed off-platform. */
export const requiresAttendancePayment = () => false;

export const formatAttendanceFeeLabel = (feeUsd) => `$${Number(feeUsd).toLocaleString()} attendance fee`;

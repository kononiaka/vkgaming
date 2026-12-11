import { FIREBASE_DATABASE_URL } from '../config/firebase';
import { authFetch, getFirebaseUid } from './authFetch';

const ATTENDANCE_CHECKOUT_DISABLED =
    'On-site registration fees are disabled. Konoplay does not process card payments on this site.';

export const fetchAttendancePayment = async (tournamentId, firebaseUid = getFirebaseUid()) => {
    if (!tournamentId || !firebaseUid) {
        return null;
    }

    const response = await authFetch(
        `${FIREBASE_DATABASE_URL}/tournaments/heroes3/${tournamentId}/attendancePaid/${encodeURIComponent(firebaseUid)}.json`
    );
    if (!response.ok) {
        return null;
    }

    const data = await response.json();
    return data && typeof data === 'object' ? data : null;
};

export const waitForAttendancePayment = async (
    tournamentId,
    { attempts = 8, delayMs = 1500, firebaseUid = getFirebaseUid() } = {}
) => {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (await hasPaidAttendance(tournamentId, firebaseUid)) {
            return true;
        }
        if (attempt < attempts - 1) {
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
    return false;
};

export const confirmAttendancePayment = async () => {
    throw new Error(ATTENDANCE_CHECKOUT_DISABLED);
};

export const hasPaidAttendance = async (tournamentId, firebaseUid = getFirebaseUid()) => {
    const payment = await fetchAttendancePayment(tournamentId, firebaseUid);
    return Boolean(payment?.paidAt);
};

export const startAttendanceCheckout = async () => {
    throw new Error(ATTENDANCE_CHECKOUT_DISABLED);
};

/**
 * CSS rotation (deg) for a live draw wheel with pointer at 12 o'clock.
 * Canvas slices are laid out from 3 o'clock, clockwise (same as legacy SpinningWheel).
 *
 * @param {number} selectedIndex index on the current wheel (0 = first remaining slot)
 * @param {number} totalSlices remaining player count on the wheel
 * @param {number} spinDurationSec
 * @param {number} jitterDeg small random offset within the slice
 */
export function computeLiveWheelSpinRotationDeg(selectedIndex, totalSlices, spinDurationSec, jitterDeg = 0) {
    if (totalSlices <= 0) {
        return 0;
    }
    const sliceAngle = 360 / totalSlices;
    const stopAngle = 360 - selectedIndex * sliceAngle - sliceAngle / 2 + jitterDeg;
    const adjustedStopAngle = (stopAngle + 270) % 360;
    const fullSpins = spinDurationSec * 360;
    return fullSpins + adjustedStopAngle;
}

/**
 * Which slice index (0-based) sits under a top pointer at the given CSS rotation.
 * Inverse of computeLiveWheelSpinRotationDeg (ignores full spins).
 */
/** When one player remains, the outcome is fixed — skip the final spin (legacy wheel behavior). */
export function shouldAutoRevealLastWheelPlayer(remainingCount, isSpinning) {
    return remainingCount === 1 && !isSpinning;
}

export function sliceIndexAtPointer(rotationDeg, totalSlices) {
    if (totalSlices <= 0) {
        return -1;
    }
    const sliceAngle = 360 / totalSlices;
    const mod = ((rotationDeg % 360) + 360) % 360;
    for (let i = 0; i < totalSlices; i += 1) {
        const center = i * sliceAngle + sliceAngle / 2;
        const aligned = (270 - center + 360) % 360;
        if (Math.abs(mod - aligned) < sliceAngle * 0.51) {
            return i;
        }
    }
    return 0;
}

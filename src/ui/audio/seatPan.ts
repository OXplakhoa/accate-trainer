const MAX_SEAT_PAN = 0.85;

/**
 * Stereo position for a seat, -1..1. Seat 0 is Hero at the bottom of the table (centre);
 * the other seats are spread around the oval, so seat i and seat n-i mirror each other.
 */
export function panForSeat(seatIndex: number, seatCount: number): number {
  if (!Number.isInteger(seatIndex) || !Number.isInteger(seatCount) || seatCount < 2) return 0;
  const index = ((seatIndex % seatCount) + seatCount) % seatCount;
  if (index === 0) return 0;
  const pan = Math.sin((2 * Math.PI * index) / seatCount) * MAX_SEAT_PAN;
  // Remove float dust so opposite seats are exactly centred.
  return Math.abs(pan) < 1e-9 ? 0 : pan;
}

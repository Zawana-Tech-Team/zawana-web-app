/** Facility booking hours, in the existing Yangon business timezone. */
export const OPENING_MINUTE = 6 * 60;
export const CLOSING_MINUTE = 22 * 60;
export const OPERATING_SLOT_COUNT = (CLOSING_MINUTE - OPENING_MINUTE) / 60;

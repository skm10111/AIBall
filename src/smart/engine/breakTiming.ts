/** Timing of the break in the middle of the race (plain numbers, shared by the race, the story engine and the dashboard). */

/** the track disappears, everybody falls and the black hole swallows them */
export const BREAK_SUCK = 2.6;
/** the conversation in the break room, with its countdown */
export const BREAK_ROOM = 10;
/** the hole throws everybody back to where they were */
export const BREAK_RELEASE = 1.4;
/** what the break adds to the video */
export const BREAK_SECONDS = BREAK_SUCK + BREAK_ROOM + BREAK_RELEASE;
/** the lines start this long into the room and end by BREAK_LINES_SECONDS */
export const BREAK_OPENING = 0.25;
export const BREAK_LINES_SECONDS = 9.85;

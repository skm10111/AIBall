/** Timing of the break in the middle of the race (plain numbers, shared by the race, the story engine and the dashboard). */

/** the track disappears, everybody falls and the black hole swallows them */
export const BREAK_SUCK = 1.5;
/** the conversation in the break room, with its countdown */
export const BREAK_ROOM = 7.2;
/** the hole throws everybody back to where they were */
export const BREAK_RELEASE = 1;
/** what the break adds to the video */
export const BREAK_SECONDS = BREAK_SUCK + BREAK_ROOM + BREAK_RELEASE;
/** the lines start this long into the room and end by BREAK_LINES_SECONDS */
export const BREAK_OPENING = 0.25;
export const BREAK_LINES_SECONDS = 7.05;

/** the break of a bet everybody knows from the opening card: one taunt and one comment, then back to the race */
export const SHORT_BREAK = { suck: 1, room: 5.2, lines: 5.05 };

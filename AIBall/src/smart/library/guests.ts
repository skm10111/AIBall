/**
 * The last joke of a paid bet: the thing everybody has been complaining about walks onto the stage on its own little
 * legs, wears a name tag and answers. Dances have no guest (they have the terrible song and the other one joining in).
 */
import type { Prop } from './betCards';

export interface Guest {
  prop: Prop;
  /** on the name tag */
  name: string;
  says: string;
}

export const GUEST_NAME_MAX = 14;
export const GUEST_SAYS_MAX = 38;

const g = (prop: Prop, name: string, says: string): Guest => ({ prop, name, says });

export const GUESTS: Readonly<Record<string, { won?: Guest; lost?: Guest }>> = {
  tacos: { won: g('taco', 'TACO 31', 'Hi! I am number thirty-one.'), lost: g('plate', 'GARY', 'Excuse me. I LIVE here.') },
  duet: { won: g('note', 'YOUR SONG', 'Finally. I can sleep.') },
  bags: { won: g('bag', 'YOUR EX', 'Hello. We need to talk.'), lost: g('burger', 'THE SNACKS', 'It was dark. We ate each other.') },
  charm: { lost: g('clover', 'LUCK', 'Sorry. I was on holiday.') },
  invention: { won: g('pipe', 'EXTRA PIPE', 'I was the important one.') },
  coffee: { won: g('coffee', 'CUP 31', 'Purple says hi.'), lost: g('sandwich', 'KEVIN', 'Hello! Your rent is late.') },
  maths: { won: g('book', 'MATHS', 'I told you. Twice.'), lost: g('book', 'PAGE TWO', 'Nobody ever visits me.') },
  lecture: { won: g('book', 'THE LECTURE', 'So... is it my turn now?'), lost: g('book', 'PART TWO', 'Hi! I am eleven hours long.') },
  pizza: { won: g('pizza', 'LAST SLICE', 'Please! I have a family!'), lost: g('pizza', 'THE PIZZA', 'I saw who bit me.') },
  laundry: { won: g('shirt', 'SHIRT', 'I was BLACK this morning!'), lost: g('shirt', 'JACKET 41', 'They told you I was dead?') },
  polish: { won: g('trophy', 'TROPHY', 'Lower. A bit lower. Ahhh.'), lost: g('sandwich', 'KEVIN', 'Close the door. I am changing.') },
  pushups: { won: g('dumbbell', 'DUMBBELL', 'Have we ever met?'), lost: g('dumbbell', 'DUMBBELL', 'Good. Only ninety-nine more.') },
  burger: { won: g('burger', 'THE BURGER', 'So... who eats WHO?'), lost: g('burger', 'THE BURGER', 'I would like a refund too.') },
  boss: { won: g('brush', 'TOOTHBRUSH', 'Oh no. Not again.'), lost: g('coffee', 'BOSS MUG', 'I heard EVERYTHING.') },
};

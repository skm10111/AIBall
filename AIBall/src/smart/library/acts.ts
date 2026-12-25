/**
 * How a bet is paid on stage: one short silly performance per bet and result, big enough to send to a friend. The
 * caption says who does what ({p} the performer, {o} the other one), the share line fits exactly that performance.
 */
import type { Prop } from './betCards';
import { GUESTS, type Guest } from './guests';
import { DANCE_REPLIES } from './roasts';

export const ACT_KINDS = ['dance', 'eat', 'scrub', 'pushup', 'carry', 'boom', 'sing', 'mute', 'sleep', 'shout'] as const;
export type ActKind = (typeof ACT_KINDS)[number];
export type Wear = 'sombrero' | 'cap' | 'shades' | 'tutu' | 'face' | 'colours';

export interface Act {
  /** who performs: the one who made the bet, or the one who offered it */
  who: 'focus' | 'other';
  kind: ActKind;
  /** in the hands, on the floor or in the mouth */
  prop?: Prop;
  wear?: Wear;
  /** what a shouting performer says */
  say?: string;
  /** the punchline after it: the performer or the other one */
  by: 'p' | 'o';
  last: string;
  caption: string;
  /** "Send this to …" */
  share: string;
  /** who walks in at the end */
  guest?: Guest;
  /** it all goes under water (or foam) in this colour; `source` is what it comes from */
  flood?: { color: string; source?: Prop };
  /** what is sung, bit by bit (readable without sound) */
  lyrics?: readonly string[];
  /** sings without the other one */
  solo?: boolean;
  /** three dogs flee from it, with luggage */
  dogs?: boolean;
  /** the guest walks out again after its line */
  quits?: boolean;
  /** the answer to a dancer's last word (default: something about the song) */
  reply?: string;
}

/** the bets whose payment is funniest to look at: these are told more often */
export const SHOWPIECES: ReadonlySet<string> = new Set(['sombrero', 'invention', 'shades', 'duet', 'pushups', 'cheer', 'pizza', 'bags', 'playlist', 'cap']);

export const CAPTION_MAX = 34;
export const SHARE_MAX = 40;
export const LAST_MAX = 42;

const a = (who: Act['who'], kind: ActKind, caption: string, share: string, more: Pick<Act, 'prop' | 'wear' | 'say' | 'by' | 'last'>): Act => ({
  who,
  kind,
  caption,
  share,
  ...more,
});

const BARE: Readonly<Record<string, { won: Act; lost: Act }>> = {
  tacos: {
    won: a('focus', 'eat', '{p} EATS ALL THE TACOS', 'whoever eats like this', { prop: 'taco', by: 'p', last: 'I regret taco number thirty.' }),
    lost: a('focus', 'scrub', '{p} WASHES EVERY DISH', 'whoever never does the dishes', { prop: 'plate', by: 'p', last: 'Why is this plate still MOVING?!' }),
  },
  sombrero: {
    won: a('focus', 'dance', "{p} IN {o}'S SOMBRERO", 'the friend who dances like this', { wear: 'sombrero', by: 'o', last: 'My hat has never been so embarrassed.' }),
    lost: a('focus', 'dance', '{p} DANCES IN PUBLIC', 'the worst dancer you know', { wear: 'sombrero', by: 'p', last: 'My knees just filed a complaint!' }),
  },
  duet: {
    won: a('other', 'mute', '{p} IS NOT ALLOWED TO SING', 'the friend who never stops singing', { by: 'p', last: 'Mmmf! MMMF! Mmmmmmf!' }),
    lost: a('focus', 'sing', '{p} AND {o}: THE DUET', 'your karaoke partner', { prop: 'note', by: 'p', last: 'The neighbours are moving out!' }),
  },
  bags: {
    won: a('other', 'carry', '{p} CARRIES EVERY BAG', 'the friend who always overpacks', { prop: 'bag', by: 'p', last: 'What is in here? Your EX?!' }),
    lost: a('focus', 'carry', '{p} CARRIES EVERY BAG', 'the friend who always overpacks', { prop: 'bag', by: 'o', last: 'Careful! The heavy one is my snacks.' }),
  },
  charm: {
    won: a('focus', 'dance', '{p} DOES THE LUCKY DANCE', 'the luckiest friend you have', { prop: 'clover', by: 'p', last: 'Lucky underwear. Do not ask.' }),
    lost: a('focus', 'shout', '{p} HAS TO SAY IT', 'the friend who hates being wrong', { say: 'LUCK IS REAL!', by: 'p', last: 'Luck is real. My talent is not.' }),
  },
  invention: {
    won: a('other', 'scrub', "{p} FIXES {o}'S TOILET", 'whoever still has to fix that thing', { prop: 'tools', by: 'p', last: 'I fixed it! What is this extra pipe?' }),
    lost: a('focus', 'boom', '{p} TESTS THE INVENTION', 'the friend who presses every button', { prop: 'bomb', by: 'o', last: 'It works. It is a dress machine.' }),
  },
  coffee: {
    won: a('focus', 'eat', '{p} AFTER 30 FREE COFFEES', 'someone who runs on coffee', { prop: 'coffee', by: 'p', last: 'I can hear colours!' }),
    lost: a('focus', 'scrub', '{p} CLEANS WITH A TOOTHBRUSH', 'whoever never cleans up', { prop: 'brush', by: 'p', last: 'Something in here just said hello!' }),
  },
  maths: {
    won: a('other', 'shout', '{p} HAS TO SAY IT', 'the friend who is never wrong', { say: 'I WAS WRONG!', by: 'p', last: 'That hurt more than the crash.' }),
    lost: a('focus', 'sleep', '{p} STUDIES ALL WEEKEND', 'whoever studies like this', { prop: 'book', by: 'o', last: 'Wake up. We are still on page one.' }),
  },
  robot: {
    won: a('focus', 'dance', '{p} AND TOASTER THE ROBOT', 'the friend who dances like a robot', { prop: 'robot', by: 'p', last: 'He dances better than all of you!' }),
    lost: a('focus', 'dance', '{p}, REPLACED BY A ROBOT', 'the friend a robot could replace', { prop: 'robot', by: 'o', last: 'The robot asked for your parking spot.' }),
  },
  lecture: {
    won: a('other', 'mute', '{p}: A WHOLE DAY OF SILENCE', 'the friend who talks too much', { by: 'o', last: 'This is the best day of my life.' }),
    lost: a('focus', 'sleep', '{p} IN HOUR THREE', 'whoever falls asleep in class', { prop: 'book', by: 'o', last: 'And now, the second introduction!' }),
  },
  shades: {
    won: a('focus', 'dance', '{p}: TOO COOL FOR THIS TRACK', 'the friend who thinks they are cool', { wear: 'shades', by: 'p', last: 'I look amazing! Where is everybody?' }),
    lost: a('focus', 'dance', '{p} WEARS PINK. ALL WEEK.', 'the friend with the worst outfits', { wear: 'tutu', by: 'p', last: 'Do NOT show this to anybody!' }),
  },
  pizza: {
    won: a('focus', 'eat', '{p} DOES NOT SHARE', 'whoever never shares their pizza', { prop: 'pizza', by: 'p', last: 'I licked every slice. They are mine.' }),
    lost: a('focus', 'carry', '{p} DELIVERS. ON FOOT.', 'whoever is always late', { prop: 'pizza', by: 'o', last: 'This is cold. And it has a bite in it.' }),
  },
  playlist: {
    won: a('other', 'dance', "{p} DANCES TO {o}'S MUSIC", 'the friend with the worst playlist', { prop: 'note', by: 'p', last: 'What IS this song?! Who hurt you?' }),
    lost: a('focus', 'dance', '{p} EVERY MORNING AT SIX', 'the worst dancer you know', { prop: 'note', by: 'p', last: 'It is six a.m.! My legs are asleep!' }),
  },
  cheer: {
    won: a('other', 'dance', '{p}, OFFICIAL CHEERLEADER', 'your biggest fan', { prop: 'pompom', by: 'p', last: 'Give me an L! For LOSER! That is me!' }),
    lost: a('focus', 'dance', "{p} WEARS {o}'S FACE", 'your biggest fan', { wear: 'face', by: 'o', last: 'Finally, you are handsome.' }),
  },
  laundry: {
    won: a('other', 'scrub', "{p} DOES {o}'S LAUNDRY", 'whoever never does the laundry', { prop: 'shirt', by: 'p', last: 'Everything is pink now. You are welcome.' }),
    lost: a('focus', 'carry', '{p} AND 40 JACKETS', 'the friend with too many clothes', { prop: 'shirt', by: 'p', last: 'These jackets have more friends than me!' }),
  },
  polish: {
    won: a('other', 'scrub', "{p} POLISHES {o}'S TROPHY", 'whoever hates losing', { prop: 'trophy', by: 'p', last: 'I can see my tears in it.' }),
    lost: a('focus', 'scrub', "{p} CLEANS {o}'S GYM", 'whoever never cleans up', { prop: 'brush', by: 'p', last: 'I found a sandwich. It has a name.' }),
  },
  pushups: {
    won: a('other', 'pushup', '{p} DOES 100 PUSH-UPS', 'whoever keeps skipping the gym', { by: 'p', last: 'I skipped a few. Like ninety.' }),
    lost: a('focus', 'pushup', '{p} TRAINS AT 5 A.M.', 'whoever keeps skipping the gym', { by: 'p', last: 'I think my arms went home!' }),
  },
  burger: {
    won: a('focus', 'eat', '{p} VS. THE GIANT BURGER', 'whoever eats like this', { prop: 'burger', by: 'p', last: 'It is looking at me. I am scared.' }),
    lost: a('other', 'eat', '{p} EATS. {o} COOKS.', 'whoever owes you a burger', { prop: 'burger', by: 'p', last: 'Needs salt. And a better chef.' }),
  },
  boss: {
    won: a('other', 'shout', '{p} SAYS SOMETHING NICE', 'whoever never says nice things', { say: 'YOU ARE... OKAY!', by: 'p', last: 'I need to wash my mouth now.' }),
    lost: a('focus', 'shout', '{p} HAS TO SAY IT', 'the friend who thinks they are the boss', { say: 'YES, BOSS!', by: 'p', last: 'I will deny this in court!' }),
  },
  cap: {
    won: a('other', 'dance', "{p} IN {o}'S COLOURS", 'the friend who always loses bets', { wear: 'colours', by: 'p', last: 'I look like a sad birthday cake.' }),
    lost: a('focus', 'dance', "{p} IN {o}'S CAP", 'the friend who always loses bets', { wear: 'cap', by: 'o', last: 'Stop. You are ruining the cap.' }),
  },
};

/** the jobs that end under water */
const FLOODS: Readonly<Record<string, { won?: Act['flood']; lost?: Act['flood'] }>> = {
  invention: { won: { color: '#3fa4f5', source: 'toilet' } },
  tacos: { lost: { color: '#8fd3ff' } },
  laundry: { won: { color: '#ff8fd0' } },
};

export const ACTS: Readonly<Record<string, { won: Act; lost: Act }>> = Object.fromEntries(
  Object.entries(BARE).map(([id, x]) => [
    id,
    {
      won: { ...x.won, guest: GUESTS[id]?.won, flood: FLOODS[id]?.won, reply: DANCE_REPLIES[id]?.won },
      lost: { ...x.lost, guest: GUESTS[id]?.lost, flood: FLOODS[id]?.lost, reply: DANCE_REPLIES[id]?.lost },
    },
  ]),
);

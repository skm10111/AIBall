/**
 * What a bet looks like on screen: the two short labels of the opening card, the thing that rains down on the focus
 * when it is paid, and the lines that put the viewer (and a friend) into the same bet. One entry per bet of bets.ts.
 */
export const PROPS = [
  'taco',
  'plate',
  'sombrero',
  'note',
  'bag',
  'clover',
  'tools',
  'bomb',
  'coffee',
  'brush',
  'letter',
  'book',
  'robot',
  'zzz',
  'shades',
  'shirt',
  'pizza',
  'pompom',
  'trophy',
  'dumbbell',
  'clock',
  'burger',
  'sandwich',
  'pipe',
  'toilet',
  'mic',
  'crown',
  'cap',
] as const;
export type Prop = (typeof PROPS)[number];

export interface BetCard {
  win: string;
  lose: string;
  winProp: Prop;
  loseProp: Prop;
  /** the same bet between the viewer and a friend (under the countdown) */
  dare: string;
}

/** bets whose prize is something the other one has to do: there the pile lands on the other one, not on the winner */
export const OTHER_PAYS: ReadonlySet<string> = new Set(['duet', 'bags', 'lecture', 'cheer', 'laundry', 'pushups', 'cap']);

const c = (win: string, winProp: Prop, lose: string, loseProp: Prop, dare: string): BetCard => ({ win, lose, winProp, loseProp, dare });

/** longest label that is read at a glance */
export const LABEL_MAX = 24;

export const BET_CARDS: Readonly<Record<string, BetCard>> = {
  tacos: c('FREE TACOS', 'taco', 'WASH ALL THE DISHES', 'plate', 'LOSER BUYS TACOS'),
  sombrero: c('WEAR THE SOMBRERO', 'sombrero', 'DANCE IN PUBLIC', 'note', 'LOSER HAS TO DANCE'),
  duet: c('CARLOS STOPS SINGING', 'zzz', 'SING A DUET', 'note', 'LOSER HAS TO SING'),
  bags: c('NEVER CARRY A BAG', 'bag', 'CARRY ALL THE BAGS', 'bag', 'LOSER CARRIES THE BAGS'),
  charm: c('A LUCKY CHARM', 'clover', 'ADMIT LUCK IS REAL', 'clover', 'LOSER OWES A FAVOUR'),
  invention: c('ROBIN FIXES MY TOILET', 'tools', 'TEST THE INVENTION', 'bomb', 'LOSER TESTS IT FIRST'),
  coffee: c('FREE COFFEE', 'coffee', 'SCRUB THE LAB', 'brush', 'LOSER BUYS COFFEE'),
  maths: c('ROBIN SAYS SORRY', 'letter', 'STUDY ALL WEEKEND', 'book', 'LOSER SAYS SORRY'),
  robot: c('NAME THE ROBOT', 'robot', 'REPLACED BY A ROBOT', 'robot', 'LOSER GETS A NEW NAME'),
  lecture: c('A DAY OF SILENCE', 'zzz', 'A 3-HOUR LECTURE', 'book', 'LOSER STAYS QUIET'),
  shades: c('COOL SUNGLASSES', 'shades', 'WEAR PINK ALL WEEK', 'shirt', 'LOSER WEARS PINK'),
  pizza: c('FREE PIZZA', 'pizza', 'DELIVER IT ON FOOT', 'pizza', 'LOSER BUYS PIZZA'),
  playlist: c('CHOOSE THE MUSIC', 'note', 'DANCE EVERY MORNING', 'clock', 'WINNER PICKS THE MUSIC'),
  cheer: c('A CHEERLEADER', 'pompom', "WEAR JOYE'S FACE", 'shirt', 'LOSER WEARS THE T-SHIRT'),
  laundry: c('FREE LAUNDRY', 'shirt', 'WASH 40 JACKETS', 'shirt', 'LOSER DOES THE LAUNDRY'),
  polish: c('REX POLISHES A TROPHY', 'trophy', 'CLEAN THE GYM', 'brush', 'LOSER CLEANS UP'),
  pushups: c('REX DOES 100 PUSH-UPS', 'dumbbell', 'TRAIN AT 5 A.M.', 'clock', 'LOSER DOES PUSH-UPS'),
  burger: c('A GIANT BURGER', 'burger', 'COOK FOR REX', 'burger', 'LOSER BUYS BURGERS'),
  boss: c('A COMPLIMENT', 'letter', 'CALL REX "BOSS"', 'crown', 'LOSER SAYS "BOSS"'),
  cap: c('REX WEARS MY COLOURS', 'shirt', "WEAR REX'S CAP", 'cap', 'LOSER WEARS THE CAP'),
};

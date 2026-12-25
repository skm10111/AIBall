/**
 * The bets of the short format. One rule everybody gets at a glance: whoever of the two loses has to do it. The opening
 * shows both of them already suffering ("ONE OF THEM HAS TO …"), the race decides who, the ending shows it. Every line
 * fits whichever of the four says it.
 */
import type { Act } from './acts';
import { GUESTS } from './guests';

export interface LoserBet {
  /** after "ONE OF THEM HAS TO" and "LOSER:" */
  label: string;
  /** both complain in the opening: the one who made the bet, then the other one */
  open: readonly [string, string];
  /** their fight on the track: 'f' made the bet, 'o' offered it; the joke is the second line */
  race: readonly [readonly ['f' | 'o', string], readonly ['f' | 'o', string]];
  /** whoever is behind on the last stretch sees it coming */
  panic: string;
  act: Omit<Act, 'who'>;
}

export const PANIC_MAX = 36;
export const LOSER_LABEL_MAX = 24;
export const LOSER_LINE_MAX = 46;

export const LOSERS: Readonly<Record<string, LoserBet>> = {
  tacos: {
    label: 'WASH 300 DISHES',
    open: ['One of these plates just growled at me!', 'Mine has a beard!'],
    race: [
      ['f', 'When did you last wash up?'],
      ['o', 'What year is it?'],
    ],
    panic: 'Not the plate with the beard!',
    act: {
      kind: 'scrub',
      prop: 'plate',
      caption: '{p} WASHES EVERY DISH',
      share: 'whoever never does the dishes',
      by: 'p',
      last: 'Why is this plate still MOVING?!',
      guest: GUESTS.tacos.lost,
      flood: { color: '#8fd3ff' },
    },
  },
  sombrero: {
    label: 'DANCE IN PUBLIC',
    open: ['My knees did not agree to this!', 'My hat is pretending not to know me!'],
    race: [
      ['o', 'Can you dance?'],
      ['f', 'Like a washing machine.'],
    ],
    panic: 'My hips are not insured!',
    act: {
      kind: 'dance',
      wear: 'sombrero',
      caption: '{p} DANCES IN PUBLIC',
      share: 'the worst dancer you know',
      by: 'p',
      last: 'My knees just filed a complaint!',
      reply: 'Complaint denied. One more song!',
    },
  },
  duet: {
    label: 'SING IN PUBLIC',
    open: ['When I sing, the dogs LEAVE.', 'When I sing, dogs pack a SUITCASE.'],
    race: [
      ['f', 'Last time you sang, my plants died!'],
      ['o', 'They died HAPPY!'],
    ],
    panic: 'Can I just go to PRISON instead?!',
    act: {
      kind: 'sing',
      solo: true,
      dogs: true,
      quits: true,
      prop: 'note',
      caption: '{p} SINGS. WE ARE SORRY.',
      share: 'the friend who ruins every birthday song',
      lyrics: ['HAPPY', 'BIRTHDAAAY', 'TO', 'MEEEEE!'],
      by: 'p',
      last: 'They went to get their friends!',
      guest: { prop: 'mic', name: 'THE MIC', says: 'I quit. Tell my family.' },
    },
  },
  bags: {
    label: 'CARRY ALL THE BAGS',
    open: ['Who packs a FRIDGE for one weekend?!', 'I think mine is snoring!'],
    race: [
      ['f', 'What do you even pack?'],
      ['o', 'Only what I need. A piano.'],
    ],
    panic: 'My arms are only decoration!',
    act: {
      kind: 'carry',
      prop: 'bag',
      caption: '{p} CARRIES EVERY BAG',
      share: 'the friend who always overpacks',
      by: 'o',
      last: 'Careful! The heavy one is my snacks.',
      guest: GUESTS.bags.lost,
    },
  },
  charm: {
    label: 'ADMIT LUCK IS REAL',
    open: ['This clover has fleas. I can feel it!', 'They are LUCKY fleas!'],
    race: [
      ['o', 'My lucky charm never fails.'],
      ['f', 'You fell off a chair today!'],
    ],
    panic: 'I will NEVER say it!',
    act: {
      kind: 'shout',
      say: 'LUCK IS REAL!',
      caption: '{p} HAS TO SAY IT',
      share: 'the friend who hates being wrong',
      by: 'p',
      last: 'Luck is real. My talent is not.',
      guest: GUESTS.charm.lost,
    },
  },
  invention: {
    label: 'TEST THE INVENTION',
    open: ['Why does the manual just say "RUN"?!', 'You got a MANUAL?!'],
    race: [
      ['f', 'Did your last test go well?'],
      ['o', 'Very well. We found one shoe.'],
    ],
    panic: 'I still need my eyebrows!',
    act: {
      kind: 'boom',
      prop: 'bomb',
      caption: '{p} TESTS THE INVENTION',
      share: 'the friend who presses every button',
      by: 'o',
      last: 'It works. It is a dress machine.',
      reply: 'It fits. I HATE that it fits.',
    },
  },
  coffee: {
    label: 'SCRUB THE LAB',
    open: ['With a TOOTHBRUSH?! It is still wet!', 'Oh. THAT is where I left it.'],
    race: [
      ['f', 'What is that green stuff in your lab?'],
      ['o', 'Careful. It can hear you.'],
    ],
    panic: 'That lab has its own weather!',
    act: {
      kind: 'scrub',
      prop: 'brush',
      caption: '{p} CLEANS WITH A TOOTHBRUSH',
      share: 'whoever never cleans up',
      by: 'p',
      last: 'Something in here just said hello!',
      guest: GUESTS.coffee.lost,
    },
  },
  maths: {
    label: 'STUDY ALL WEEKEND',
    open: ['Page one took me nine hours!', 'I have been holding it upside down!'],
    race: [
      ['o', 'You have a 3 percent chance.'],
      ['f', 'You said that yesterday. I won!'],
    ],
    panic: 'My brain is full since Monday!',
    act: {
      kind: 'sleep',
      prop: 'book',
      caption: '{p} STUDIES ALL WEEKEND',
      share: 'whoever studies like this',
      by: 'o',
      last: 'Wake up. We are still on page one.',
      guest: GUESTS.maths.lost,
    },
  },
  robot: {
    label: 'DANCE WITH A TOASTER',
    open: ['It is leading! Why is it leading?!', 'Mine wants to see other people!'],
    race: [
      ['o', 'The robot already does your job.'],
      ['f', 'It is a TOASTER!'],
    ],
    panic: 'The toaster leads! It ALWAYS leads!',
    act: {
      kind: 'dance',
      prop: 'robot',
      caption: '{p} DANCES WITH A TOASTER',
      share: 'the friend who dances like a robot',
      by: 'o',
      last: 'The robot asked for your parking spot.',
      reply: 'Give it back! I LIVE there!',
    },
  },
  lecture: {
    label: 'SURVIVE A LONG LECTURE',
    open: ['Hour three. We are still at "Hello"!', 'I have grown a beard in here!'],
    race: [
      ['o', 'My lecture has a surprise ending.'],
      ['f', 'It ENDS?!'],
    ],
    panic: 'I cannot sleep with open eyes!',
    act: {
      kind: 'sleep',
      prop: 'book',
      caption: '{p} IN HOUR THREE',
      share: 'whoever falls asleep in class',
      by: 'o',
      last: 'And now, the second introduction!',
      guest: GUESTS.lecture.lost,
    },
  },
  shades: {
    label: 'WEAR PINK ALL WEEK',
    open: ['Do NOT send this to my boss!', 'Too late. The boss wants one too!'],
    race: [
      ['f', 'Can you see in those sunglasses?'],
      ['o', 'Nothing. I have been lost since Monday.'],
    ],
    panic: 'Pink makes me look delicious!',
    act: {
      kind: 'dance',
      wear: 'tutu',
      caption: '{p} WEARS PINK. ALL WEEK.',
      share: 'the friend with the worst outfits',
      by: 'p',
      last: 'Why does it fit me SO WELL?!',
      reply: 'I measured you while you slept.',
    },
  },
  pizza: {
    label: 'DELIVER PIZZA ON FOOT',
    open: ['Forty stairs! And I ate it on the way!', 'I took mine to the wrong COUNTRY!'],
    race: [
      ['o', 'Where is my pizza? I ordered in MARCH!'],
      ['f', 'It is almost at the stairs!'],
    ],
    panic: 'The pizza is faster than me!',
    act: {
      kind: 'carry',
      prop: 'pizza',
      caption: '{p} DELIVERS. ON FOOT.',
      share: 'whoever is always late',
      by: 'o',
      last: 'This is cold. And it has a bite in it.',
      guest: GUESTS.pizza.lost,
    },
  },
  playlist: {
    label: 'DANCE AT 6 A.M.',
    open: ['It is 6 a.m.! Even the birds complained!', 'A bird just called the POLICE!'],
    race: [
      ['f', 'Your playlist made my phone cry!'],
      ['o', 'That is the good part. Wait for the tuba.'],
    ],
    panic: '6 A.M. is not a real time!',
    act: {
      kind: 'dance',
      prop: 'note',
      caption: '{p} EVERY MORNING AT SIX',
      share: 'the worst dancer you know',
      by: 'p',
      last: 'My legs are still in BED!',
      reply: 'Good. This song is nine hours long.',
    },
  },
  cheer: {
    label: "WEAR THE WINNER'S FACE",
    open: ['My own mirror asked me to leave!', 'Mine moved in with the neighbours!'],
    race: [
      ['f', 'Why is your face on that T-shirt?'],
      ['o', 'The mug was sold out.'],
    ],
    panic: 'I just got used to MY face!',
    act: {
      kind: 'dance',
      wear: 'face',
      caption: "{p} WEARS {o}'S FACE",
      share: 'your biggest fan',
      by: 'o',
      last: 'Finally, you are handsome.',
      reply: 'My mirror just screamed.',
    },
  },
  laundry: {
    label: 'CARRY 40 JACKETS',
    open: ['One of these jackets is BREATHING!', 'Mine is holding my hand!'],
    race: [
      ['f', 'Why do you own forty jackets?'],
      ['o', 'I had forty-one. We do not talk about it.'],
    ],
    panic: 'I do not even have shoulders!',
    act: {
      kind: 'carry',
      prop: 'shirt',
      caption: '{p} AND 40 JACKETS',
      share: 'the friend with too many clothes',
      by: 'p',
      last: 'These jackets have more friends than me!',
      guest: GUESTS.laundry.lost,
    },
  },
  polish: {
    label: 'CLEAN THE GYM',
    open: ['I found a sandwich. It said hello!', 'That is Kevin. He lives here.'],
    race: [
      ['f', 'Your gym smells like old cheese!'],
      ['o', 'That IS old cheese. For protein.'],
    ],
    panic: 'I know what lives in that gym!',
    act: {
      kind: 'scrub',
      prop: 'brush',
      caption: '{p} CLEANS THE GYM',
      share: 'whoever never cleans up',
      by: 'p',
      last: 'Why is the floor CHEWY?!',
      guest: GUESTS.polish.lost,
    },
  },
  pushups: {
    label: 'DO 100 PUSH-UPS',
    open: ['My arms have left the group chat!', 'I am not resting. I live here now!'],
    race: [
      ['f', 'How many push-ups can you do?'],
      ['o', 'All of them.'],
    ],
    panic: 'I get tired counting to 100!',
    act: {
      kind: 'pushup',
      caption: '{p} DOES 100 PUSH-UPS',
      share: 'whoever keeps skipping the gym',
      by: 'p',
      last: 'I skipped a few. Like ninety.',
      guest: GUESTS.pushups.won,
    },
  },
  burger: {
    label: 'EAT THE GIANT BURGER',
    open: ['It is looking at me. I am scared!', 'Mine just ordered a SALAD!'],
    race: [
      ['o', 'I want my burger medium.'],
      ['f', 'I once burned a glass of water.'],
    ],
    panic: 'That burger looked at ME hungry!',
    act: {
      kind: 'eat',
      prop: 'burger',
      caption: '{p} VS. THE GIANT BURGER',
      share: 'whoever eats like this',
      by: 'p',
      last: 'I ate for an hour. It got BIGGER!',
      guest: GUESTS.burger.won,
    },
  },
  boss: {
    label: 'SAY "YES, BOSS!"',
    open: ['I would rather eat my own shoe!', 'I already ate mine!'],
    race: [
      ['o', 'Say it with me: "Yes, Boss!"'],
      ['f', 'My mouth just resigned.'],
    ],
    panic: 'My mouth refuses to say it!',
    act: {
      kind: 'shout',
      say: 'YES, BOSS!',
      caption: '{p} HAS TO SAY IT',
      share: 'the friend who thinks they are the boss',
      by: 'p',
      last: 'I will deny this in court!',
      guest: GUESTS.boss.lost,
    },
  },
  cap: {
    label: 'WEAR THE SMELLY CAP',
    open: ['This cap smells like victory. And feet!', 'Something in mine just sneezed!'],
    race: [
      ['o', 'I have never washed this cap.'],
      ['f', 'Is that why it has a shadow?'],
    ],
    panic: 'That cap has its own flies!',
    act: {
      kind: 'dance',
      wear: 'cap',
      caption: '{p} IN THE SMELLY CAP',
      share: 'the friend who always loses bets',
      by: 'p',
      last: 'Why is the cap WARM?!',
      reply: 'It was asleep. You woke it up.',
    },
  },
};

/** the same payment for both results: only who pays it changes */
export function loserActs(id: string): { won: Act; lost: Act } {
  const { act } = LOSERS[id];
  return { won: { ...act, who: 'other' }, lost: { ...act, who: 'focus' } };
}

/**
 * The joke of the opening clip: while the punishment is already going on, the one who made the bet complains about it.
 * One line per bet, understood without knowing anybody. Said by whoever made the bet, so it fits all four.
 */
export const PLEA_MAX = 46;

export const PLEAS: Readonly<Record<string, string>> = {
  tacos: 'One of these plates just growled at me!',
  sombrero: 'My knees did not agree to this!',
  duet: 'Even the microphone is trying to leave!',
  bags: 'Who packs a fridge for one weekend?!',
  charm: 'This clover has fleas. I can feel it!',
  invention: 'Why does the manual just say "RUN"?!',
  coffee: 'With a TOOTHBRUSH?! It is still wet!',
  maths: 'Page one took me nine hours!',
  robot: 'I was fired by a TOASTER!',
  lecture: 'Hour three. We are still at "Hello"!',
  shades: 'Do NOT send this to my boss!',
  pizza: 'Forty stairs! And I ate it on the way!',
  playlist: 'It is 6 a.m.! Even the birds complained!',
  cheer: 'My own mirror asked me to leave!',
  laundry: 'One of these socks is moving!',
  polish: 'I found a sandwich. It said hello!',
  pushups: 'My arms have left the group chat!',
  burger: 'I burned the SALAD!',
  boss: 'I would rather eat my own shoe!',
  cap: 'This cap smells like victory. And feet!',
};

/** "Now playing": the terrible song under a dance, readable without sound */
export const SONGS = [
  'TUBA OF LOVE (9-HOUR MIX)',
  'MY EX PLAYS THE ACCORDION',
  'CAT ON A TRUMPET, PART 4',
  'POLKA FOR ONE LEFT FOOT',
  'HE DROPPED THE BASS. AND THE PIANO',
  'I LEARNED THIS SONG TODAY',
] as const;
export const songOf = (episode: number): string => SONGS[Math.abs(episode) % SONGS.length];

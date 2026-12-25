/**
 * What the two of a bet say to each other during the sprint: one short fight about exactly this bet, with a joke in
 * every line and the best one last. 'f' made the bet, 'o' offered it. It fits whoever is in front.
 */
export type RoastLine = readonly ['f' | 'o', string];
export const ROAST_MAX = 44;

export const ROASTS: Readonly<Record<string, readonly [RoastLine, RoastLine, RoastLine]>> = {
  tacos: [
    ['o', 'My dishes are from last summer.'],
    ['f', 'Which summer?!'],
    ['o', 'One of them has a beard.'],
  ],
  sombrero: [
    ['o', 'Can you dance?'],
    ['f', 'Like a washing machine.'],
    ['o', 'Perfect. I sold tickets.'],
  ],
  duet: [
    ['f', 'You sing like a stuck door!'],
    ['o', 'Thank you! I practise in lifts.'],
    ['f', 'People take the STAIRS now!'],
  ],
  bags: [
    ['f', 'What do you even pack?'],
    ['o', 'Only what I need. A piano.'],
    ['f', 'It is a TWO-DAY trip!'],
  ],
  charm: [
    ['o', 'My lucky charm never fails.'],
    ['f', 'You fell off a chair today!'],
    ['o', 'And I landed on my face. Lucky!'],
  ],
  invention: [
    ['f', 'Did your last test go well?'],
    ['o', 'Very well. We found one shoe.'],
    ['o', 'We gave it a lovely funeral.'],
  ],
  coffee: [
    ['f', 'What is that green stuff in your lab?'],
    ['o', 'We do not call it "stuff" any more.'],
    ['o', 'It has a name. And opinions.'],
  ],
  maths: [
    ['o', 'You have a 3 percent chance.'],
    ['f', 'You said that yesterday. I won!'],
    ['o', 'Yes. Yesterday ruined my weekend.'],
  ],
  robot: [
    ['o', 'The robot already does your job.'],
    ['f', 'It is a TOASTER!'],
    ['o', 'And people like it more.'],
  ],
  lecture: [
    ['o', 'My lecture has a surprise ending.'],
    ['f', 'It ENDS?!'],
    ['o', 'No. That is the surprise.'],
  ],
  shades: [
    ['f', 'Can you see anything in those?'],
    ['o', 'Nothing. I have been lost since Monday.'],
    ['o', 'Who are you, by the way?'],
  ],
  pizza: [
    ['o', 'I live on the ninth floor.'],
    ['f', 'Is there a lift?'],
    ['o', 'There was. I ate too much pizza.'],
  ],
  playlist: [
    ['f', 'Your playlist made my phone cry!'],
    ['o', 'That is the good part. Wait for the tuba.'],
    ['o', 'Nine of them. It is a love song.'],
  ],
  cheer: [
    ['f', 'Why is your face on that T-shirt?'],
    ['o', 'The mug was sold out.'],
    ['o', 'Do not worry. I own all of them.'],
  ],
  laundry: [
    ['f', 'Why do you own forty jackets?'],
    ['o', 'I had forty-one. We do not talk about it.'],
    ['f', 'Now I HAVE to know!'],
  ],
  polish: [
    ['f', 'Your gym smells like old cheese!'],
    ['o', 'That IS old cheese. For protein.'],
    ['f', 'It moved. The cheese MOVED!'],
  ],
  pushups: [
    ['f', 'How many push-ups can you do?'],
    ['o', 'All of them.'],
    ['f', 'You are out of breath from talking!'],
  ],
  burger: [
    ['o', 'I want my burger medium.'],
    ['f', 'I once burned a glass of water.'],
    ['o', '...I will have the salad.'],
  ],
  boss: [
    ['o', 'Say it with me: "Yes, Boss!"'],
    ['f', 'My mouth just resigned.'],
    ['o', 'It needs my signature for that.'],
  ],
  cap: [
    ['o', 'I have never washed this cap.'],
    ['f', 'Is that why it has a shadow?'],
    ['o', 'That is not a shadow.'],
  ],
};

/** the answer to the last word of each dance (the bets about music have SONG_REPLIES) */
export const DANCE_REPLIES: Readonly<Record<string, { won?: string; lost?: string }>> = {
  sombrero: { won: 'It asked me to keep going!', lost: 'Complaint denied. One more song!' },
  duet: { lost: 'Good! More room for the tuba!' },
  charm: { won: 'I did not ask. I will NEVER ask.' },
  robot: { won: 'He is a TOASTER!', lost: 'Give it back! I LIVE there!' },
  shades: { won: 'You are talking to a wall.', lost: 'Too late. It is my wallpaper now.' },
  cheer: { won: 'Louder! They missed it in Japan!', lost: 'My mirror just screamed.' },
  cap: { won: 'Do not move. I have candles.', lost: 'The cap is ruining ME!' },
};

/** the winner's answer to "what is this song?!" */
export const SONG_REPLIES = [
  'It gets worse. Here is the tuba solo!',
  'This is only the introduction.',
  'You will love the next nine hours.',
  'Shh. My favourite part is coming.',
] as const;

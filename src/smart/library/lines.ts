/**
 * Smart Power Grid dialogue beyond the seed set: story openers per category, responses, closers, the characters'
 * signature lines, victory and reaction lines. Format: "[emotion] text" (no tag = the slot's default emotion).
 *
 * Variables (resolved from history and the editable profiles; a line whose variable cannot be filled is never used):
 * {focus} {winner} {rival} {pet} {sister} {brother} {cousin} {friend} {grandmother} {mother} {streak} {next}
 * {losses} {milestone} {wins} {food} {stakes} {accessory} {h2h} {episode}
 *
 * The signature lines are short nods to famous catchphrases (Joye: the sitcom charmer; Rex: American film heroes;
 * Robin: German thinkers and composers; Carlos: Mexican TV comedy), said in the characters' own situations.
 */
import type { CharKey, StoryCategory } from '../types';

export type Pool = Record<CharKey, string[]>;

/** an opener: the focus character's first line; personal ones are events (with a cooldown) */
export interface Opener {
  text: string;
  /** personal event id ('' = not a personal event) */
  event?: string;
  /** what the story is about, for the reaction after the race ("Abuela's dinner") */
  stakes?: string;
  /** recorded on the profile when the episode is committed */
  grants?: { accessory?: string };
  /** the opener makes a promise: to a relative / pet role (or a literal like "the neighbourhood"), and what */
  promise?: { to: string; what: string };
}

type OpenerPool = Record<CharKey, Array<string | Opener>>;

export const OPENERS: Partial<Record<StoryCategory, OpenerPool>> = {
  'season-opener': {
    rex: ['[confident] Race one. The trophy already knows my name.', '[smug] New season, same champion. Me.', "[determined] I've trained all winter for this grid."],
    carlos: ['[excited] Vamos, amigos! A brand-new season!', '[happy] The whole familia is watching today!', '[excited] I brought snacks AND determination.'],
    robin: ['[neutral] Day one of the experiment. Hypothesis: I win.', '[confident] I have modelled every lane of this grid.', '[neutral] A fresh data set. How exciting.'],
    joye: ["[smug] How you doin', Power Grid?", "[happy] New season, new sunglasses. Let's go.", "[confident] Relax, everyone. I'm here now."],
  },
  revenge: {
    rex: [
      '[angry] {winner} beat me last time. That was a one-off.',
      "[determined] I've watched {winner}'s replay twenty times.",
      '[angry] {winner}, today you pay me back with interest.',
    ],
    carlos: [
      "[determined] {winner}, I'm coming for my rematch!",
      '[determined] Abuela said: get it back from {winner}, mijo.',
      "[determined] Last time was {winner}'s day. Today is mine.",
    ],
    robin: [
      '[determined] {winner} won with luck. I came with a plan.',
      "[neutral] I have studied {winner}'s every lane choice.",
      '[determined] Revenge is just a well-calculated rematch.',
    ],
    joye: ['[smug] {winner}, enjoy it while it lasts.', "[determined] Okay {winner}. Now I'm actually trying.", '[smug] {winner} took my trophy. I want it back.'],
  },
  'win-streak': {
    rex: ["[smug] {streak} wins in a row. Who's stopping me?", '[confident] Make it {next}? Easy.', '[smug] {pet} has a whole trophy wall now.'],
    carlos: [
      '[excited] {streak} wins in a row! Abuela ran out of shelves!',
      '[excited] The lucky charm is on fire! {next} in a row?',
      "[happy] {streak} straight! The familia can't believe it.",
    ],
    robin: ['[proud] {streak} consecutive wins. The pattern holds.', '[confident] Probability of {next} in a row: rising.', '[proud] My streak is now statistically significant.'],
    joye: ["[smug] {streak} in a row. I'm barely trying.", '[confident] {next} in a row? Cool. Sure.', "[smug] Somebody stop me. Or don't."],
  },
  'loss-streak': {
    rex: [
      '[angry] {losses} races without a win. That ends today.',
      '[frustrated] {losses} straight losses. My trophy shelf is dusty.',
      "[determined] I don't do losing streaks. Not anymore.",
    ],
    carlos: ['[sad] {losses} races without a win. Abuela is worried.', '[determined] {losses} losses? Carlos never gives up!', '[nervous] My lucky charm owes me {losses} wins.'],
    robin: [
      '[frustrated] {losses} losses in a row. My model needs work.',
      '[neutral] {losses} failures. Every one taught me something.',
      '[determined] Statistically, my win is overdue.',
    ],
    joye: ['[sad] {losses} races without a win. Not my brand.', '[determined] {losses} losses. Fine. Effort mode on.', '[nervous] {friend} stopped asking how I did.'],
  },
  milestone: {
    rex: [
      '[determined] One more win and I hit {milestone} championships.',
      '[confident] {milestone} trophies today. Write it down.',
      '[smug] Trophy number {milestone} is already engraved. Probably.',
      "[determined] {milestone} wins. That's the only number I care about.",
    ],
    carlos: [
      "[excited] One more win and it's {milestone} trophies for the familia!",
      '[excited] {milestone} wins today? Abuela already baked a cake!',
      '[happy] Win number {milestone}! The familia made a banner!',
      '[nervous] {milestone} wins... no pressure, Carlos. No pressure.',
    ],
    robin: [
      '[proud] One win from {milestone}. A round number. Satisfying.',
      '[confident] Today I reach {milestone} championships. Calculated.',
      '[neutral] Championship {milestone}: probability favourable.',
      '[excited] {milestone} wins would complete my data set.',
    ],
    joye: [
      "[smug] {milestone} wins today? I'll need a bigger shelf.",
      '[confident] One more for {milestone}. Should be chill.',
      '[smug] {milestone} wins. Somebody call the statue guy.',
      '[happy] Win {milestone} today? Cool, cool.',
    ],
  },
  underdog: {
    rex: ["[frustrated] Everyone thinks I'm done. Watch this.", '[determined] Fewest wins? Fine. The comeback starts now.', '[angry] Count me out? Big mistake.'],
    carlos: ["[determined] Nobody picks Carlos. That's my secret weapon.", '[happy] The underdog always gets the best tacos.', '[determined] Small hat, big heart. Watch me.'],
    robin: [
      '[neutral] My odds are low. That makes the result more interesting.',
      '[determined] Underestimated variables cause surprises.',
      '[neutral] Low expectations. Excellent conditions for a surprise.',
    ],
    joye: ["[smug] Nobody's betting on me? Perfect.", '[confident] Underdog looks good on me.', '[smug] Low odds, high style.'],
  },
  rivalry: {
    rex: [
      '[angry] {rival} and I are {h2h} head to head. Not for long.',
      "[smug] {rival}, today it's just you and me.",
      '[determined] Beating {rival} matters more than the trophy.',
    ],
    carlos: [
      "[determined] {rival}, mi amigo, today you're my rival.",
      '[smug] {rival} and me: {h2h}. Time to break it!',
      '[excited] {rival}, today the familia picks a side. Mine!',
      '[determined] Ay, {rival}. This one is personal.',
    ],
    robin: [
      '[neutral] {rival} and I stand at {h2h}. Today adds data.',
      '[determined] I have a whole spreadsheet about {rival}.',
      '[smug] {rival}, I have predicted your every move.',
      '[neutral] {rival} versus Robin. A classic experiment.',
    ],
    joye: [
      '[smug] {rival} thinks this is a rivalry. Cute.',
      "[confident] {h2h} with {rival}? Let's fix that.",
      '[smug] {rival}, try to keep up today.',
      '[happy] Me and {rival} again? Cool. I like the attention.',
    ],
  },
  friendly: {
    rex: ['[smug] Loser buys everyone cheeseburgers.', "[happy] Friendly race today. I'll still win though.", '[smug] Loser polishes my trophies for a week.'],
    carlos: ['[happy] Whoever loses helps Abuela with the dishes!', '[excited] Winner picks the music tonight!', '[happy] Loser dances in front of Abuela!'],
    robin: ['[neutral] Friendly wager: loser reads my research paper.', '[happy] A friendly race. Low stakes, high data.', '[neutral] Loser solves my puzzle book. All of it.'],
    joye: ['[happy] Loser carries my sunglasses for a week.', "[smug] Friendly race? I'm always friendly.", '[happy] Loser buys pizza. Margherita. Extra cheese.'],
  },
  birthday: {
    rex: [{ text: "[proud] It's my birthday. I deserve a trophy cake.", event: 'birthday', stakes: 'my birthday' }],
    carlos: [{ text: "[excited] It's my birthday! The familia is throwing a fiesta!", event: 'birthday', stakes: 'my birthday fiesta' }],
    robin: [{ text: '[happy] Today is my birthday. Another year of data.', event: 'birthday', stakes: 'my birthday' }],
    joye: [{ text: "[smug] It's my birthday. Everyone wears sunglasses today.", event: 'birthday', stakes: 'my birthday party' }],
  },
  family: {
    rex: [
      { text: "[caring] {sister} is watching today. I can't lose in front of her.", event: 'rex-sister-watching', stakes: '{sister}' },
      { text: '[smug] {brother} says I can be beaten. Today I prove otherwise.', event: 'rex-brother-bet', stakes: 'bragging rights over {brother}' },
    ],
    carlos: [
      { text: '[caring] Abuela is cooking dinner for the winner tonight.', event: 'carlos-abuela-dinner', stakes: "Abuela's dinner" },
      { text: '[excited] {sister} made me a lucky bracelet!', event: 'carlos-sister-bracelet', stakes: "{sister}'s bracelet" },
      { text: '[happy] Mamá said if I win, she makes churros!', event: 'carlos-mama-churros', stakes: "Mamá's churros" },
      { text: '[excited] {cousin} bet a whole allowance on me!', event: 'carlos-cousin-bet', stakes: "{cousin}'s allowance" },
    ],
    robin: [
      { text: '[nervous] {sister} is visiting. She thinks racing is unscientific.', event: 'robin-sister-visit', stakes: 'proving {sister} wrong' },
      { text: "[neutral] {sister} sent me her own strategy. It's... bold.", event: 'robin-sister-strategy', stakes: "{sister}'s strategy" },
    ],
    joye: [
      { text: '[happy] {brother} came to watch. Gotta look cool.', event: 'joye-brother-watch', stakes: '{brother}' },
      { text: "[smug] {friend} says I can't win twice this month.", event: 'joye-friend-bet', stakes: 'my bet with {friend}' },
    ],
  },
  pet: {
    rex: [
      { text: '[caring] {pet} has a vet visit tonight. I promised a trophy first.', event: 'rex-pet-vet', stakes: '{pet}', promise: { to: 'pet', what: 'a trophy' } },
      { text: '[frustrated] {pet} chewed my lucky cap. Racing without it.', event: 'rex-pet-cap', stakes: 'my chewed-up cap' },
    ],
    carlos: [],
    robin: [
      { text: '[confused] {pet} pressed delete on my strategy file.', event: 'robin-pet-delete', stakes: 'my lost strategy' },
      { text: "[caring] {pet} slept on my notes. I'm taking it as approval.", event: 'robin-pet-notes', stakes: '{pet}' },
    ],
    joye: [
      { text: '[caring] {pet} is watching from the window today.', event: 'joye-pet-window', stakes: '{pet}' },
      { text: '[confused] {pet} hid my good sunglasses. These are my backup.', event: 'joye-pet-sunglasses', stakes: 'my missing sunglasses' },
    ],
  },
  commitment: {
    rex: [
      {
        text: '[determined] I promised {sister} a trophy for her birthday.',
        event: 'rex-promise-sister',
        stakes: 'my promise to {sister}',
        promise: { to: 'sister', what: 'a trophy' },
      },
    ],
    carlos: [
      {
        text: "[determined] I promised Abuela I'd win before her birthday.",
        event: 'carlos-promise-abuela',
        stakes: 'my promise to Abuela',
        promise: { to: 'grandmother', what: 'a win' },
      },
      {
        text: '[determined] I promised Abuela my next trophy would be hers.',
        event: 'carlos-promise-abuela-trophy',
        stakes: 'my promise to Abuela',
        promise: { to: 'grandmother', what: 'a trophy' },
      },
      { text: "[caring] I promised {sister} I'd win one for her.", event: 'carlos-promise-sister', stakes: 'my promise to {sister}', promise: { to: 'sister', what: 'a win' } },
      {
        text: "[nervous] I told the whole neighbourhood I'd win today.",
        event: 'carlos-promise-neighbours',
        stakes: 'the whole neighbourhood',
        promise: { to: 'the neighbourhood', what: 'a win' },
      },
    ],
    robin: [
      {
        text: "[neutral] I promised my lab a victory chart. It's blank so far.",
        event: 'robin-promise-chart',
        stakes: 'my victory chart',
        promise: { to: 'my lab', what: 'a victory chart' },
      },
      {
        text: '[caring] I promised {sister} a podium photo. She collects them.',
        event: 'robin-promise-sister',
        stakes: 'my promise to {sister}',
        promise: { to: 'sister', what: 'a podium photo' },
      },
    ],
    joye: [
      {
        text: "[nervous] I promised {friend} I'd finally take this seriously.",
        event: 'joye-promise-friend',
        stakes: 'my promise to {friend}',
        promise: { to: 'friend', what: 'a win' },
      },
    ],
  },
  misunderstanding: {
    rex: [{ text: "[confused] Wait, the trophy isn't for whoever arrives first?", event: 'rex-rules-confusion', stakes: 'reading the rules' }],
    carlos: [{ text: '[confused] I thought today was a cooking race. I brought tacos.', event: 'carlos-cooking-race', stakes: 'my tacos' }],
    robin: [{ text: '[confused] I prepared for a chess match. This is a race?', event: 'robin-chess-prep', stakes: 'my chess preparation' }],
    joye: [{ text: '[confused] Someone said this was a pool party.', event: 'joye-pool-party', stakes: 'the pool party' }],
  },
  food: {
    rex: [{ text: "[smug] I ate three cheeseburgers. That's fuel.", event: 'rex-burgers', stakes: 'three cheeseburgers' }],
    carlos: [
      { text: "[happy] Abuela's tacos give me superpowers. Scientifically.", event: 'carlos-tacos', stakes: "Abuela's tacos" },
      { text: '[nervous] I ate too many churros. Is the track spinning?', event: 'carlos-churros', stakes: 'too many churros' },
    ],
    robin: [{ text: '[neutral] Five coffees. My reaction time is now theoretical.', event: 'robin-coffee', stakes: 'five coffees' }],
    joye: [{ text: '[happy] Pizza before a race. Trust the process.', event: 'joye-pizza', stakes: 'pre-race pizza' }],
  },
  experiment: {
    rex: [{ text: '[confident] New training: I sprint with {pet} every morning.', event: 'rex-training', stakes: 'the new training' }],
    carlos: [{ text: '[excited] Robin helped me with a strategy. I understood half!', event: 'carlos-robin-strategy', stakes: "Robin's strategy" }],
    robin: [
      { text: '[excited] Today I test a new theory: lanes have moods.', event: 'robin-lane-theory', stakes: 'my lane theory' },
      { text: "[neutral] I built a machine that predicts winners. It said 'no comment'.", event: 'robin-machine', stakes: 'my prediction machine' },
      { text: '[confident] Experiment 47: racing without overthinking.', event: 'robin-no-thinking', stakes: 'experiment 47' },
    ],
    joye: [{ text: '[smug] My new strategy: doing nothing. Very advanced.', event: 'joye-nothing', stakes: 'my do-nothing strategy' }],
  },
  'lucky-charm': {
    rex: [{ text: "[smug] I don't need luck. But I brought a horseshoe anyway.", event: 'rex-horseshoe', stakes: 'my horseshoe' }],
    carlos: [
      { text: "[excited] I found a new lucky charm. It's shinier!", event: 'carlos-new-charm', stakes: 'my new lucky charm' },
      { text: '[nervous] My lucky charm is missing! Has anyone seen it?', event: 'carlos-lost-charm', stakes: 'my lost lucky charm' },
      { text: '[happy] Abuela blessed my lucky charm twice today.', event: 'carlos-blessed-charm', stakes: 'the double-blessed charm' },
    ],
    robin: [{ text: "[confused] Carlos gave me a lucky charm. I'm testing it.", event: 'robin-charm-test', stakes: 'the lucky charm test' }],
    joye: [{ text: '[smug] My lucky charm? These sunglasses.', event: 'joye-charm-shades', stakes: 'my lucky sunglasses' }],
  },
  accessory: {
    rex: [{ text: '[proud] New racing gloves. Very aerodynamic.', event: 'rex-gloves', stakes: 'the new gloves', grants: { accessory: 'racing gloves' } }],
    carlos: [{ text: '[excited] Check out my new golden sombrero band!', event: 'carlos-band', stakes: 'the golden band', grants: { accessory: 'golden sombrero band' } }],
    robin: [{ text: '[proud] New glasses. I can now see the probability.', event: 'robin-glasses', stakes: 'the new glasses', grants: { accessory: 'new glasses' } }],
    joye: [{ text: "[smug] New sunglasses. Even shinier. You're welcome.", event: 'joye-shades', stakes: 'the new sunglasses', grants: { accessory: 'mirror sunglasses' } }],
  },
  'power-discovery': {
    rex: [{ text: '[surprised] I think I can sense legendary skills now.', event: 'rex-sense', stakes: 'my legendary sense' }],
    carlos: [{ text: "[surprised] When I hum Abuela's song, I roll faster!", event: 'carlos-song', stakes: "Abuela's song" }],
    robin: [{ text: '[excited] I discovered combos follow a pattern. Maybe.', event: 'robin-pattern', stakes: 'the combo pattern' }],
    joye: [{ text: '[surprised] When I relax, the good skills find me.', event: 'joye-relax-power', stakes: 'the relax power' }],
  },
  mystery: {
    rex: [{ text: "[nervous] Someone left a note: 'Rex won't finish first.'", event: 'rex-note', stakes: 'the mystery note' }],
    carlos: [{ text: "[confused] Someone ate Abuela's cake. Nobody is talking.", event: 'carlos-cake', stakes: 'the cake mystery' }],
    robin: [{ text: "[confused] My notebook has a page I didn't write.", event: 'robin-page', stakes: 'the mystery page' }],
    joye: [{ text: "[surprised] There's a gift box at my lane. No name.", event: 'joye-gift', stakes: 'the mystery gift' }],
  },
};

/** the responder's line (conflict): reacting to the focus character */
export const RESPONSES: Record<'tease' | 'doubt' | 'support' | 'joke' | 'rival', Pool> = {
  tease: {
    rex: [
      '[smug] Cute speech, {focus}.',
      "[smug] {focus}, I'll wave from the podium.",
      '[smug] Bold words for a future second place.',
      '[smug] Say that again after the race, {focus}.',
    ],
    carlos: [
      '[happy] Ay, {focus}, you say that every week!',
      '[smug] {focus}, save some trophy for the rest of us.',
      '[happy] Big talk, {focus}! I like it.',
      '[smug] {focus}, Abuela says pride comes before a fall.',
    ],
    robin: [
      '[neutral] {focus}, your confidence exceeds your data.',
      '[smug] Statistically, {focus}, that is optimistic.',
      "[neutral] Noted, {focus}. I'll file that under fiction.",
      '[smug] Interesting claim, {focus}. Unsupported.',
    ],
    joye: [
      '[smug] Sure, {focus}. Whatever helps.',
      "[smug] {focus}, relax. You're sweating.",
      '[smug] Cute, {focus}. Real cute.',
      "[smug] {focus}, I've heard that before. From you.",
    ],
  },
  doubt: {
    rex: ['[smug] {focus}? Winning? Today? Doubt it.', "[smug] I'll believe it when I see it, {focus}.", '[neutral] {focus}, you said that last time too.'],
    carlos: ['[confused] Are you sure, {focus}? Last time was rough.', '[nervous] Hmm, {focus}, maybe bring a lucky charm.', '[confused] {focus}, is this a plan or a wish?'],
    robin: ['[neutral] The data does not support you, {focus}.', '[neutral] {focus}, your odds are roughly 25 percent.', '[confused] I ran the numbers, {focus}. Twice.'],
    joye: ['[confused] Wait, {focus}, are you serious?', "[smug] {focus}, that's a lot of confidence for one ball.", "[confused] Didn't you say that yesterday, {focus}?"],
  },
  support: {
    rex: ["[caring] Fine. Good luck, {focus}. You'll need it.", '[caring] Go get it, {focus}. Just not before me.', '[neutral] Respect, {focus}. Now race.'],
    carlos: ['[caring] Vamos, {focus}! I believe in you!', '[happy] Abuela is cheering for you too, {focus}!', '[caring] You got this, {focus}, amigo!'],
    robin: [
      "[caring] Good luck, {focus}. Statistically, you'll need it.",
      "[neutral] {focus}, I calculated your chances. They're not zero.",
      "[caring] Do your best, {focus}. I'll take notes.",
    ],
    joye: ["[caring] You'll be fine, {focus}. Relax.", "[happy] Go, {focus}! I'll cheer. Quietly.", "[caring] {focus}, you've got this. Probably."],
  },
  joke: {
    rex: ['[smug] Is that a pep talk or a cry for help?', "[smug] Even {pet} isn't buying it.", '[happy] Somebody get {focus} a tissue.'],
    carlos: ['[happy] Ay, this is better than a telenovela!', '[happy] Somebody make popcorn! No, tacos!', '[excited] {focus}, can I sell tickets to this?'],
    robin: ["[neutral] I'm adding this to my comedy data set.", "[confused] Is this one of those jokes I don't get?", '[neutral] Fascinating. Please continue.'],
    joye: ['[smug] Could this race BE any more dramatic?', '[happy] I came for a race, not a soap opera.', "[smug] {focus}, you're doing great. Keep talking."],
  },
  rival: {
    rex: ["[angry] {focus}, you're not even in my league.", "[smug] Keep dreaming, {focus}. I'll keep winning.", '[angry] Head to head? Bring it, {focus}.'],
    carlos: ["[determined] Ay, {focus}, today I'm serious!", '[determined] {focus}, mi amigo, prepare to lose!', "[smug] You and me, {focus}. Let's go!"],
    robin: [
      "[neutral] {focus}, I've prepared a chart of your weaknesses.",
      '[determined] Our rivalry ends today, {focus}. Statistically.',
      "[smug] {focus}, I've simulated this race 400 times.",
    ],
    joye: ["[smug] {focus}, you're cute when you're competitive.", "[smug] Rival? I'm just here for the vibes, {focus}.", "[determined] Fine, {focus}. Let's make it interesting."],
  },
};

/** the focus character's closing line (determination) */
export const CLOSERS: Pool = {
  rex: [
    '[determined] Watch and learn.',
    "[determined] Trophy's mine. End of story.",
    '[confident] Just watch me.',
    '[determined] No excuses today.',
    '[smug] Obviously.',
    '[confident] Trophy, meet your owner.',
    '[determined] Second place is for other people.',
    '[smug] Try to keep up.',
  ],
  carlos: [
    '[excited] Vamos!',
    '[determined] For the familia!',
    "[excited] Let's go, amigos!",
    '[determined] Carlos never gives up!',
    '[happy] Today we celebrate!',
    '[determined] Abuela, this one is for you!',
    '[excited] Ándale, ándale!',
    '[happy] Corazón and wheels, amigos!',
  ],
  robin: [
    '[determined] Executing the plan.',
    '[confident] The numbers are on my side.',
    '[neutral] Let the experiment begin.',
    "[determined] Calculated. Let's go.",
    '[confident] Fascinating. Begin.',
    '[determined] Hypothesis: I win. Testing now.',
    '[neutral] Variables locked. Rolling.',
    '[confident] Precision beats luck.',
  ],
  joye: [
    '[confident] Relax. I got this.',
    "[smug] Cool. Let's do it.",
    '[confident] Watch the master.',
    '[smug] Easy.',
    '[determined] Fine. Effort mode.',
    "[smug] Sunglasses on. Let's roll.",
    '[confident] Chill, but fast.',
    '[smug] Watch and relax.',
  ],
};

/**
 * Signature lines: short nods to famous catchphrases. Used as a closer or a reaction when the profile lists
 * 'signature' in its dialogue categories.
 */
export const SIGNATURE: Pool = {
  joye: [
    "[smug] How you doin'?",
    "[smug] Joye doesn't share trophies!",
    '[confused] Could this track BE any longer?',
    "[smug] How you doin', trophy?",
    '[confused] We were on a break! From winning.',
    '[determined] Pivot! Pivot! Lane change!',
  ],
  rex: [
    "[smug] I'll be back. With the trophy.",
    '[confident] Show me the trophy!',
    "[smug] You talkin' to me? Yeah, I'm winning.",
    '[determined] I feel the need. The need for speed.',
    '[confident] To the podium and beyond!',
    "[smug] Here's looking at you, second place.",
    '[nervous] Houston, we have a problem.',
    '[smug] Life is like a box of trophies. I take them all.',
  ],
  robin: [
    '[neutral] Everything is relative. Especially your chances.',
    '[smug] The universe does not play dice. These skill orbs do.',
    '[confident] Imagination beats knowledge. I have both.',
    "[determined] What doesn't defeat me makes me statistically stronger.",
    '[surprised] Mehr Licht! I need more data!',
    "[determined] Da-da-da-DUMM. That's fate knocking.",
    '[neutral] Same race, expecting a different result? Insanity.',
  ],
  carlos: [
    '[smug] No contaban con mi astucia!',
    '[confused] Fue sin querer queriendo!',
    '[excited] Síganme los buenos!',
    '[happy] Eso, eso, eso!',
    '[frustrated] Se aprovechan de mi nobleza!',
    '[smug] Lo sospeché desde un principio.',
    '[surprised] Chanfle!',
  ],
};

/** the winner's line in the victory moment */
export const VICTORY: Record<'default' | 'streak' | 'comeback' | 'tie' | 'milestone', Pool> = {
  default: {
    rex: ['[proud] Told you. Champion.', '[smug] Was there ever any doubt?', '[smug] Too easy.'],
    carlos: ['[excited] VAMOS! I did it!', '[excited] Abuela! We won!', '[excited] Fiesta tonight, amigos!', '[happy] The lucky charm delivers!'],
    robin: ['[proud] Exactly as calculated.', '[proud] The hypothesis is confirmed.', '[happy] Victory. And the data agrees.', '[smug] Precisely.'],
    joye: ['[smug] Cool. I win.', "[smug] How you doin', trophy?", "[happy] Didn't even break a sweat.", "[smug] You're welcome, everyone."],
  },
  streak: {
    rex: ['[smug] {streak} in a row. Get used to it.', '[proud] {streak} straight. Dynasty.'],
    carlos: ['[excited] {streak} in a row! Abuela needs a bigger house!', '[excited] {streak} wins! The familia is going crazy!'],
    robin: ['[proud] {streak} consecutive wins. A trend.', '[smug] {streak} in a row. The pattern holds.'],
    joye: ['[smug] {streak} in a row. Barely trying.', '[smug] {streak} straight. Somebody stop me.'],
  },
  comeback: {
    rex: ["[proud] Who's laughing now?", '[proud] The comeback is complete.'],
    carlos: ['[excited] From the bottom to the top! Vamos!', '[excited] Never give up, amigos!'],
    robin: ['[proud] The anomaly has been corrected.', '[happy] Regression to the mean. In my favour.'],
    joye: ['[smug] Comeback season. Cool.', '[happy] Told you. Suspense.'],
  },
  tie: {
    rex: ["[frustrated] A tie? I'll take half. For now.", '[smug] Sharing. Just this once.'],
    carlos: ['[happy] A tie! Two fiestas!', '[happy] We share it! Familia style!'],
    robin: ['[surprised] Identical power. Remarkable.', '[neutral] A tie. Statistically delicious.'],
    joye: ['[smug] A tie? We both look good.', '[happy] Sharing is cool. Sometimes.'],
  },
  milestone: {
    rex: ['[proud] {wins} championships. Legend status.', '[proud] Trophy number {wins}. Of course.'],
    carlos: ['[excited] {wins} trophies for the familia!', '[excited] Number {wins}! Abuela, are you watching?'],
    robin: ['[proud] {wins} wins. A round, beautiful number.', '[proud] Championship {wins}. Documented.'],
    joye: ['[smug] {wins} wins. I should get a statue.', '[smug] Number {wins}. Cool.'],
  },
};

/** the emotional reaction after the result; it ties back to the opening story */
export const REACTIONS: Record<'won-story' | 'lost-story' | 'first-lost' | 'doubter-wrong' | 'loser' | 'runner-up', Pool> = {
  /** the focus character won what the story was about */
  'won-story': {
    rex: ['[caring] That one was for {stakes}.', '[proud] {stakes}: delivered.', '[happy] See? I keep my word. {stakes}.'],
    carlos: ['[excited] That was for {stakes}! Vamos!', '[caring] {stakes}, we did it!', '[happy] Gracias, everyone! For {stakes}!'],
    robin: ['[proud] {stakes}: success.', '[happy] Result recorded. For {stakes}.', '[proud] That settles {stakes}.'],
    joye: ['[caring] That was for {stakes}. Cool, right?', '[happy] {stakes}? Handled.', '[smug] Told you. {stakes}.'],
  },
  /** the focus character lost */
  'lost-story': {
    rex: ['[frustrated] Sorry, {stakes}. Next time.', "[angry] This isn't over. {stakes} deserves better.", '[sad] I let {stakes} down. Not again.'],
    carlos: ['[sad] Ay, sorry {stakes}. Next week!', '[caring] Abuela says next time. I believe her.', '[sad] So close. {stakes} will have to wait.'],
    robin: ['[frustrated] {stakes}: inconclusive. Repeating the test.', '[sad] {stakes} did not go to plan.', '[neutral] A setback for {stakes}. Recalculating.'],
    joye: ['[sad] Sorry, {stakes}. I tried. Kind of.', "[confused] {stakes}? Let's not talk about it.", '[determined] Okay. {stakes} gets a rematch.'],
  },
  /** reached the arena first but lost on power */
  'first-lost': {
    rex: ["[angry] I finished FIRST! Doesn't that count?", '[frustrated] Fastest ball, wrong skills. Typical.'],
    carlos: ["[confused] I got here first! Where's my trophy?", '[sad] First to arrive, last to celebrate. Ay.'],
    robin: ['[frustrated] Fastest is not strongest. I knew that.', '[confused] First finish, wrong result. Fascinating.'],
    joye: ["[confused] Wait, being first doesn't win?", '[smug] Fastest and coolest. Just not champion.'],
  },
  /** the responder doubted the focus, and the focus won */
  'doubter-wrong': {
    rex: ['[frustrated] Okay, fine. {focus} earned it.', "[frustrated] I was wrong. Don't tell anyone."],
    carlos: ['[happy] Okay {focus}, you proved me wrong!', '[surprised] Ay! {focus} really did it!'],
    robin: ['[surprised] My prediction about {focus} was incorrect.', '[neutral] I underestimated {focus}. Noted.'],
    joye: ['[surprised] Huh. {focus} actually did it.', '[smug] Okay {focus}. Respect.'],
  },
  /** someone who did not win */
  loser: {
    rex: ['[angry] Rematch. Now.', '[frustrated] The skills hate me.', '[angry] Unbelievable.'],
    carlos: ['[sad] Ay, so close!', '[determined] Next time, amigos!', '[confused] Was my lucky charm asleep?'],
    robin: ['[frustrated] Recalculating.', '[sad] That was not in the model.', '[frustrated] Unacceptable data.'],
    joye: ['[sad] Not my day.', '[confused] Did I win? No? Cool.', '[smug] I let them have this one.'],
  },
  /** second in the power ranking */
  'runner-up': {
    rex: ['[angry] So close I can taste it.', '[frustrated] Second. Unacceptable.'],
    carlos: ['[frustrated] Second! One more skill, amigos!', '[sad] So close! Ay, ay, ay.'],
    robin: ['[frustrated] Second by a margin of luck.', '[neutral] Runner-up. Data saved.'],
    joye: ['[smug] Silver still looks good on me.', "[frustrated] Second? Okay, I'm annoyed."],
  },
};

/** the opening's hook card: a question for the viewer, by story category */
export const HOOKS: Partial<Record<StoryCategory, string[]>> = {
  'season-opener': ['Who wins the first race?', 'A new season begins. Who takes it?'],
  'previous-winner': ['Can {focus} win again?', 'Will {focus} defend the title?'],
  revenge: ['Will {focus} get revenge on {winner}?', 'Can {focus} beat {winner} this time?'],
  'second-place': ['Can {focus} finally take first?', 'Is today the day {focus} wins?'],
  'third-place': ['Can {focus} climb the podium?', 'Will {focus} bounce back?'],
  'last-place': ['Can {focus} escape last place?', 'Is a {focus} comeback coming?'],
  'win-streak': ['Can {focus} make it {next} in a row?', 'Will anyone stop {focus}?'],
  'loss-streak': ['Can {focus} end the losing streak?', 'Will {focus} finally win?'],
  milestone: ['Will {focus} reach {milestone} wins?', 'Is win number {milestone} coming for {focus}?'],
  underdog: ['Can the underdog {focus} pull it off?', 'Will {focus} shock everyone?'],
  rivalry: ['{focus} or {rival}: who wins this time?', 'Who wins the {focus} vs {rival} rivalry?'],
  friendly: ['Who ends up paying?', 'Who wins the friendly bet?'],
  birthday: ['Can {focus} win on their birthday?', 'A birthday trophy for {focus}?'],
  family: ['Can {focus} win for {stakes}?', 'Will {focus} make the family proud?'],
  pet: ['Can {focus} win for {stakes}?', 'Can {focus} win anyway?'],
  commitment: ['Can {focus} keep the promise?', 'Will {focus} deliver?'],
  misunderstanding: ['Will {focus} figure it out in time?', 'Can {focus} still win?'],
  food: ['Fuel or mistake? Watch {focus}.', 'Will {stakes} help {focus} win?'],
  experiment: ['Will the experiment work?', 'Can {focus} prove it?'],
  'lucky-charm': ['Will the lucky charm work?', 'Is {focus} lucky today?'],
  accessory: ['Will the new look help {focus}?', 'New gear, new result?'],
  'power-discovery': ['Is the new power real?', 'Will {focus} unlock it?'],
  mystery: ['What is going on?', 'Who is behind it?'],
  cliffhanger: ['Tonight we find out.', 'The answer is coming.'],
  manual: ['Who wins today?'],
};

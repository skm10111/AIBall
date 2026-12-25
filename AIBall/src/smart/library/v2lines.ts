/**
 * Smart Power Grid V2 dialogue: connected conversations and history-aware victories.
 *
 *  - RETORTS: the focus character answers the reply it just got (by reply kind), so the opening is an exchange
 *    and not three separate announcements.
 *  - ASIDES: a third character's short comic aside on the argument ("Should I call Abuela? This sounds serious.").
 *  - REVENGE: openers that quote the real power margin of the last race ({margin}), and the winner's answers.
 *  - VICTORY_V2: victory lines for what the win really is (first win, second, three in a row, a new best streak,
 *    the end of a drought, a close win, beating the rival, a power record); every claim is checked against the
 *    history before the slot is chosen (see ending.ts).
 *
 * Same format as lines.ts: "[emotion] text"; a line whose variable cannot be filled is never used.
 */
import type { Pool } from './lines';

export const RETORTS: Record<'tease' | 'doubt' | 'support' | 'joke' | 'rival', Pool> = {
  tease: {
    rex: ['[smug] Laugh now. Podium later.', '[confident] Keep talking. It helps me focus.', "[smug] You'll see who's laughing."],
    carlos: ['[happy] Ay, you only tease the dangerous ones!', '[determined] Laugh, amigo. Then watch me.', "[smug] Abuela says jealousy isn't a strategy."],
    robin: ['[neutral] Teasing does not change the probabilities.', '[smug] Your sarcasm is noted. And irrelevant.', '[confident] Mock the method. Then lose to it.'],
    joye: ['[smug] Cute. Still faster than you.', "[smug] I'll frame that comment. Next to my trophy.", '[confident] Talk is cheap. Watch.'],
  },
  doubt: {
    rex: ['[determined] Doubt me. I love proving people wrong.', '[angry] Doubt it? Watch me.', '[confident] Write that down. Then cross it out.'],
    carlos: ['[determined] Doubt me all you want. Carlos never gives up!', '[happy] Everyone doubted me last time too. Vamos!', '[determined] Watch me, amigo. Just watch.'],
    robin: ['[neutral] Did you calculate the probabilities?', '[smug] Your doubt is statistically insignificant.', '[determined] Then this will be an interesting experiment.'],
    joye: ['[smug] Doubt is cute. Watch this.', "[confident] I'll remember you said that.", '[smug] Relax. Just watch.'],
  },
  support: {
    rex: ["[caring] Thanks. Don't tell anyone I said that.", '[neutral] Appreciated. Now watch me win.', '[confident] Good. Cheer louder.'],
    carlos: ['[caring] Gracias, amigo! That means a lot!', '[happy] With friends like you, how can I lose?', '[excited] Vamos! Let’s do it together!'],
    robin: ['[caring] Thank you. Your support is now a variable.', '[happy] That raises my morale by twelve percent.', '[neutral] Encouragement noted. And appreciated.'],
    joye: ['[caring] Thanks. You’re okay, you know.', "[happy] See? This is why we're friends.", '[smug] I knew you were a fan.'],
  },
  joke: {
    rex: ["[frustrated] Laugh it up. I'm serious.", '[smug] Funny. Watch the race.', '[angry] Comedy hour is over.'],
    carlos: ['[happy] Ay, you are terrible! I love it.', '[happy] Okay, okay, that was funny.', '[excited] Laugh, then cheer for me!'],
    robin: ['[confused] Was that a joke? I will analyse it later.', '[neutral] Humour detected. Ignoring it.', '[smug] Fascinating. Still winning.'],
    joye: ['[smug] I make jokes here, thanks.', '[happy] Okay, that was good. Still winning.', '[smug] Funny. Watch this.'],
  },
  rival: {
    rex: ['[angry] My league, my rules. Bring it.', '[determined] You and me. Finish line.', "[smug] I've been waiting for this."],
    carlos: ['[determined] Then let the best ball win!', '[excited] A real rivalry! Abuela will love this!', "[determined] Bring it, amigo. I'm ready."],
    robin: ['[determined] Then may the better model win.', '[neutral] Rivalry accepted. Recording results.', '[confident] I welcome the data.'],
    joye: ['[smug] Okay. Now it’s interesting.', "[confident] Fine. I'll try a little.", '[smug] You asked for it.'],
  },
};

/** a third character's short comic aside on the exchange */
export const ASIDES: Pool = {
  rex: ['[smug] Can we race already?', '[smug] Are you two done? I have a trophy to win.', "[neutral] Wake me up when it's my turn to win."],
  carlos: ['[surprised] Should I call Abuela? This sounds serious.', '[happy] Ay, this is better than a telenovela!', '[excited] Somebody make popcorn!'],
  robin: ["[neutral] I'm recording this. For science.", '[neutral] Fascinating. Please continue.', '[confused] Is this how friendship works?'],
  joye: ["[smug] Can we make this quick? I've got plans tonight.", "[smug] Wow. Okay. I'm getting snacks.", '[happy] Love the drama. Keep going.'],
};

/** openers that quote the real margin of the last race (focus lost to {winner} by {margin} power) */
export const REVENGE_MARGIN: Pool = {
  rex: ["[angry] {margin} power, {winner}. That's all that saved you.", '[determined] {margin} power short. Not today, {winner}.', '[angry] I lost by {margin}. That ends now.'],
  carlos: [
    '[determined] {margin} power, {winner}! Today I get it back!',
    '[determined] Abuela counted. Only {margin} power, {winner}.',
    '[determined] {margin} power. So close, amigo. Not today.',
  ],
  robin: [
    '[determined] {margin} power, {winner}. Within the margin of error.',
    '[neutral] I lost by {margin}. I have corrected the model.',
    '[determined] {margin} power, {winner}. Statistically, revenge.',
  ],
  joye: [
    "[smug] {margin} power, {winner}. That's all that saved you.",
    '[determined] {margin} power. You got lucky, {winner}.',
    '[smug] {margin} power, {winner}. Enjoy it while it lasts.',
  ],
};

/** the last winner answers a margin revenge opener */
export const REVENGE_ANSWER: Pool = {
  rex: ['[smug] {margin} or two hundred. My trophy looks the same.', '[smug] Close only counts in horseshoes.', '[smug] A win is a win, {focus}.'],
  carlos: ['[happy] {margin} power is still a fiesta, amigo!', '[smug] Close, {focus}. But the trophy came home with me.', '[happy] Ay, {focus}, a win is a win!'],
  robin: ['[neutral] {margin} power is a clear, measurable win.', '[smug] The margin was small. The result was not.', '[neutral] Mathematically, {focus}, I still won.'],
  joye: ['[smug] {margin} or two hundred. Still my trophy.', '[smug] Close, {focus}. Not close enough.', '[smug] A win is a win. Cool, right?'],
};

/** victory lines by what the win really is */
export const VICTORY_V2: Record<'first' | 'second' | 'three' | 'best-streak' | 'drought' | 'close' | 'rival' | 'record' | 'repeat', Pool> = {
  /** the first official win ever */
  first: {
    rex: ['[proud] My first trophy. The first of many!', '[excited] Finally! Number one!', '[proud] First win. Get used to it.'],
    carlos: ['[excited] Abuela! I finally did it!', '[excited] My first trophy! Vamos!', '[excited] First win, amigos! Fiesta!'],
    robin: ['[proud] The experiment was a success!', '[happy] I won! What is the refund policy on joy?', '[proud] First victory. The model works.'],
    joye: ['[smug] First trophy. Not a bad start.', '[smug] First win. Looks good on me.', '[happy] First one. Cool.'],
  },
  /** the second win ever (not in a row) */
  second: {
    rex: ['[proud] Trophy number two. Shelf is filling up.', '[smug] Two wins. Told you the first was no fluke.'],
    carlos: ['[excited] Two trophies! Abuela needs a shelf!', '[happy] Number two! The familia is so proud!'],
    robin: ['[proud] Two wins. Now it is a pattern.', '[happy] A second win. The first was not luck.'],
    joye: ['[smug] Two trophies. Matching set.', "[smug] Win number two. I'm getting good at this."],
  },
  /** three wins in a row (or more) */
  three: {
    rex: ['[smug] Three in a row. Who can stop me?', '[proud] {streak} straight. Dynasty.'],
    carlos: ['[excited] {streak} in a row! Abuela needs a bigger house!', '[excited] {streak} wins! The familia is going crazy!'],
    robin: ['[proud] {streak} consecutive wins. A trend.', '[smug] {streak} in a row. The pattern holds.'],
    joye: ['[smug] {streak} in a row. Barely trying.', '[smug] {streak} straight. Somebody stop me.'],
  },
  /** a new longest win streak (from 3) */
  'best-streak': {
    rex: ['[proud] {streak} in a row. My best ever!', '[smug] {streak} straight. A new record. Mine.'],
    carlos: ['[excited] {streak} in a row! My best streak ever!', '[excited] A new record! {streak} straight, amigos!'],
    robin: ['[proud] {streak} consecutive wins. A personal record.', '[happy] {streak} in a row. New best. Recorded.'],
    joye: ['[smug] {streak} straight. Never done that before. Cool.', '[smug] My best streak yet. {streak}.'],
  },
  /** the end of a run of {losses} races without a win (3+) */
  drought: {
    rex: ['[proud] Who was counting? I was. It ends now!', "[proud] I'm back. Did you miss me?"],
    carlos: ["[excited] I told you I wasn't giving up!", '[excited] Abuela! The drought is over!'],
    robin: ['[happy] The anomaly has been corrected.', '[proud] Patience, data, victory.'],
    joye: ['[smug] Comeback season. Cool.', '[happy] Told you. I was just warming up.'],
  },
  /** won by a small margin */
  close: {
    rex: ['[proud] Close. But mine.', "[smug] A win's a win. Even by a hair."],
    carlos: ['[excited] Ay, that was close! But we did it!', '[excited] By a whisker! Vamos!'],
    robin: ['[surprised] A narrow margin. But significant.', '[happy] Close. The model held.'],
    joye: ["[smug] Close one. I'll take it.", '[smug] Suspense. On purpose. Obviously.'],
  },
  /** beat the profile rival, who came second */
  rival: {
    rex: ['[smug] Sorry, {rival}. Better luck next time.', '[proud] {rival}, that one is mine.'],
    carlos: ['[happy] Sorry, {rival}! Not today, amigo!', '[excited] {rival}, the trophy stays with me!'],
    robin: ['[smug] {rival}, the data has spoken.', '[proud] Rivalry result: me.'],
    joye: ['[smug] {rival}, cute try.', '[smug] Sorry, {rival}. Not sorry.'],
  },
  /** a new personal power record */
  record: {
    rex: ['[proud] {power} power! My best ever!', '[smug] {power}. New personal record.'],
    carlos: ['[excited] {power} power! Abuela, a new record!', '[excited] My best ever! {power}!'],
    robin: ['[proud] {power} power. A personal record.', '[happy] {power}. Best result on file.'],
    joye: ['[smug] {power} power. New record. Cool.', '[smug] {power}. My best yet.'],
  },
  /** any further win (needs 2+ wins: these talk about a collection) */
  repeat: {
    rex: ['[proud] Another one for the shelf.', '[smug] Back where I belong.'],
    carlos: ['[excited] Another trophy for Abuela!', '[happy] The shelf gets another one!'],
    robin: ['[proud] Another result for the archive.', '[happy] Another win. Consistency.'],
    joye: ['[smug] Another one. Cool.', '[smug] Back on top. Obviously.'],
  },
};

/** second again (the race before too) */
export const RUNNER_UP_AGAIN: Pool = {
  rex: ['[frustrated] Second. Again. Unacceptable.', '[angry] Second twice. Not funny.'],
  carlos: ['[sad] Silver again. Ay.', '[frustrated] Second again? Abuela, I tried!'],
  robin: ['[frustrated] Second again. A troubling pattern.', '[neutral] Runner-up twice. Adjusting.'],
  joye: ["[frustrated] Second again? Now I'm annoyed.", '[smug] Silver again. Still looks good.'],
};

/** more lines for the most used victory pools (registered after the originals; ids continue their numbering) */
export const MORE_VICTORY: Record<'default' | 'repeat' | 'close' | 'rival' | 'tie', Pool> = {
  default: {
    rex: ['[proud] Champion. Say it with me.', '[smug] Was there ever any doubt?'],
    carlos: ['[excited] Tacos for everyone! On me!', '[happy] Champion, amigos! Who knew?'],
    robin: ['[proud] Result confirmed. Precisely as planned.', '[smug] The numbers never lie.'],
    joye: ['[smug] Winning looks good on me.', '[happy] Oh! I won? Cool.'],
  },
  repeat: {
    rex: ['[smug] Rex wins. Water is wet.', '[proud] Back on top where I belong.', '[smug] Same champion. Different day.'],
    carlos: ['[excited] Champion again! Abuela, call the neighbours!', '[happy] I could get used to this, amigos!', '[proud] Back on top. Fiesta time!'],
    robin: ['[proud] Repeatable results. Excellent science.', '[smug] Another data point for Robin.', '[proud] Winning, again. Consistent.'],
    joye: ['[smug] Back on top. Hi, everyone.', "[happy] I won again? I'm good at this!", '[smug] Champion, but make it casual.'],
  },
  close: {
    rex: ['[excited] By a hair! Still counts!', '[proud] Close? I was in control.'],
    carlos: ['[excited] Ay! That was too close!', '[happy] My heart! But I won!'],
    robin: ['[surprised] A narrow margin. Still a margin.', '[proud] Close, but correct.'],
    joye: ['[surprised] Whoa, that was close!', '[smug] Close finish. Cool finish.'],
  },
  rival: {
    rex: ['[smug] Sorry, {rival}. Not sorry.', '[proud] {rival} chased. Rex delivered.'],
    carlos: ['[happy] Better luck next time, {rival}!', '[excited] {rival}, the tacos are on you!'],
    robin: ['[smug] {rival}, please review my results.', '[proud] Ahead of {rival}. As planned.'],
    joye: ["[smug] Hey {rival}, how you doin'?", '[happy] Good race, {rival}. I won though.'],
  },
  tie: {
    rex: ['[frustrated] A tie? Fine. I won half.', '[smug] Co-champion. The better half.'],
    carlos: ['[happy] Two winners! Double fiesta!', '[excited] Share the trophy? Deal!'],
    robin: ['[neutral] A tie. Statistically fair.', '[confused] Identical scores. Fascinating.'],
    joye: ['[happy] We both won? Love it.', '[smug] Sharing looks good on me.'],
  },
};

/** more lines for the most used reaction pools */
export const MORE_REACTIONS: Record<'doubter-wrong' | 'first-lost' | 'runner-up' | 'loser', Pool> = {
  'doubter-wrong': {
    rex: ['[surprised] Huh. {focus} pulled it off.', '[frustrated] Fine, {focus}. One time.', '[frustrated] Lucky day, {focus}. Enjoy it.'],
    carlos: ['[happy] {focus}! I owe you tacos!', '[surprised] Ay, {focus}! I was wrong!', '[happy] Okay {focus}, I believe now!'],
    robin: ['[surprised] {focus} beat my forecast.', '[neutral] Revising my opinion of {focus}.', '[frustrated] {focus} broke my model.'],
    joye: ['[happy] Nice one, {focus}!', '[surprised] Wait, {focus} won? Cool!', '[smug] Fine, {focus}. Well played.'],
  },
  'first-lost': {
    rex: ['[angry] Fastest ball, no trophy? Rigged!', '[frustrated] Speed is not enough. Noted.', '[angry] First! And for what?'],
    carlos: ['[sad] Fast legs, empty hands. Ay.', '[confused] First at the party, no cake?', '[frustrated] Speed was free. Power was not.'],
    robin: ['[frustrated] Speed without power. Inefficient.', '[neutral] First arrival. Wrong variable.', '[sad] Fast, but not strong. Recorded.'],
    joye: ['[confused] First? But no trophy?', '[smug] At least I was fast.', "[sad] Speed doesn't count? Rude."],
  },
  'runner-up': {
    rex: ['[angry] Second is first loser.', '[frustrated] One skill short. One!', '[determined] Silver? Never again.'],
    carlos: ['[sad] Silver. Abuela still loves me.', '[determined] Next time, gold, amigos!', '[frustrated] So close, I can smell the tacos.'],
    robin: ['[frustrated] Second place. Margin of error.', '[determined] Adjusting the strategy.', '[neutral] Runner-up. Analysing why.'],
    joye: ['[happy] Second! Is that good?', '[smug] Second place, first in style.', '[confused] Silver? I wanted shiny gold.'],
  },
  loser: {
    rex: ['[frustrated] The track hates me.', '[determined] Next race is mine.'],
    carlos: ['[sad] My lucky sombrero failed me.', '[determined] Mañana, amigos. Mañana.'],
    robin: ['[frustrated] Recalibrating everything.', '[determined] The next model will win.'],
    joye: ['[happy] I had fun though!', '[confused] Wait, it was a race?'],
  },
};

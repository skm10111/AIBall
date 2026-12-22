/**
 * Memory-aware dialogue: promises, callbacks to older episodes, relationship moments and story-arc beats. Same
 * format as the main library ("[emotion] text"); added to the library under "mem.*" slots, so the anti-repetition
 * rules apply to them too.
 *
 * Variables: {recipient} {promise} (a promise), {memory} {ep} (a memory: its phrase and episode), {other} (the other
 * character of a pair), {losses} {wins} {target} {attempt} (statistics / arc progress), plus every library variable.
 * A line whose variable cannot be filled is never used.
 */
import type { CharKey } from '../types';

type Pool = Record<CharKey, string[]>;

export const MEMORY_POOLS: Record<string, Pool> = {
  // ---- promises ---------------------------------------------------------------------------------------------------
  /** the focus character brings up an open promise */
  'mem.promise.open': {
    rex: ['[determined] I still owe {recipient} {promise}. Today I pay up.', '[caring] {recipient} is still waiting for {promise}. Not for long.'],
    carlos: [
      '[determined] I still owe {recipient} {promise}.',
      '[caring] {recipient}, today I bring you {promise}. Lo prometo!',
      '[determined] A promise is a promise. {promise} for {recipient}.',
    ],
    robin: ['[neutral] Open item: {promise} for {recipient}. Closing it today.', '[determined] I promised {recipient} {promise}. I keep my promises.'],
    joye: ["[nervous] I promised {recipient} {promise}. I'm starting to sweat.", '[determined] {recipient} is still waiting on {promise}. No pressure.'],
  },
  /** …after a near miss (second last time) */
  'mem.promise.close': {
    rex: ["[determined] Second last time. {recipient}, today it's real.", "[determined] Almost had it, {recipient}. Not today's problem."],
    carlos: ['[determined] Almost, {recipient}. Almost! Today for real.', '[determined] So close last time. {recipient}, this is the day!'],
    robin: ['[neutral] Last result: second. Today: {promise} for {recipient}.', '[determined] The gap was small. {recipient}, today I close it.'],
    joye: ["[determined] So close last time. {recipient}, this one's yours.", "[nervous] Almost doesn't count, {recipient}. I know."],
  },
  /** the promise as a supporting theme (the focus's closing line) */
  'mem.promise.aside': {
    rex: ["[caring] And this one's for {recipient}.", '[determined] Besides, {recipient} is waiting.'],
    carlos: ['[caring] This one is for {recipient}. Vamos!', '[caring] And {recipient} is still waiting for {promise}.'],
    robin: ['[caring] Also, I owe {recipient} {promise}.', '[neutral] Plus, there is the matter of {promise} for {recipient}.'],
    joye: ['[caring] Plus, {recipient} is waiting. No pressure.', '[caring] And I still owe {recipient} {promise}.'],
  },
  /** victory that keeps a promise */
  'mem.win.promise': {
    rex: ["[proud] {recipient}! Told you I'd deliver!", '[happy] Promise kept, {recipient}!'],
    carlos: ['[excited] {recipient}! This trophy is finally coming home!', '[excited] {recipient}, I did it! I kept my promise!'],
    robin: ['[proud] {recipient}: promise fulfilled. Documented.', '[happy] {recipient}, I kept my word. Statistically certain.'],
    joye: ['[happy] {recipient}! Promise kept. Told you I was serious.', '[caring] That was for you, {recipient}. Promise kept.'],
  },
  /** the promise is still open after a loss */
  'mem.react.promise-lost': {
    rex: ['[frustrated] Not yet, {recipient}. But I will.', "[determined] Sorry, {recipient}. I don't quit on promises."],
    carlos: ['[sad] One day, {recipient}. I promise.', '[determined] Not today, {recipient}. But soon!'],
    robin: ['[sad] Sorry, {recipient}. The promise stands.', '[neutral] {recipient}, the promise remains open. Recalculating.'],
    joye: ['[sad] Sorry, {recipient}. Rain check?', "[determined] {recipient}, I'm not done. Promise."],
  },
  /** …and second this time */
  'mem.react.promise-close': {
    rex: ['[frustrated] So close, {recipient}. So close.', '[frustrated] Second. {recipient}, next time.'],
    carlos: ['[determined] Almost, {recipient}. Almost!', "[sad] So close, {recipient}! Next time it's yours."],
    robin: ['[neutral] Second. {recipient}, the promise is nearly kept.', '[frustrated] A small margin, {recipient}. Very small.'],
    joye: ['[sad] Almost had it, {recipient}. Almost.', '[frustrated] So close, {recipient}. Seriously.'],
  },

  // ---- reactions shaped by relationships ---------------------------------------------------------------------------
  /** the winner to a close runner-up they respect */
  'mem.react.respect': {
    rex: ['[smug] Not bad, {focus}. You almost had me.', '[neutral] Good race, {focus}. Almost.'],
    carlos: ['[happy] {focus}, amigo, you were amazing!', "[caring] Good race, {focus}. You'll get me next time."],
    robin: ['[neutral] {focus}, your result was statistically impressive.', '[neutral] Close race, {focus}. Well played.'],
    joye: ['[smug] Good race, {focus}. Almost cool enough.', '[caring] Respect, {focus}. That was close.'],
  },
  /** the runner-up's answer */
  'mem.react.next-time': {
    rex: ['[determined] Next time, {winner}.', '[smug] Enjoy it while it lasts, {winner}.'],
    carlos: ['[happy] Next time, amigo!', '[happy] Gracias, {winner}! Next time, me!'],
    robin: ['[determined] Next time, the numbers favour me.', '[neutral] Thank you, {winner}. Rematch scheduled.'],
    joye: ['[smug] Next time, {winner}. Count on it.', '[happy] Thanks, {winner}. Next one is mine.'],
  },
  /** a rival admits the other was better */
  'mem.react.concede': {
    rex: ['[frustrated] Fine, {winner}. You earned that one.', '[frustrated] I hate saying it. Good race, {winner}.'],
    carlos: ['[happy] You earned it, {winner}!', '[caring] Felicidades, {winner}. Really.'],
    robin: ['[neutral] Well played, {winner}. Recorded.', '[neutral] {winner} was better today. A fact.'],
    joye: ['[neutral] Okay, {winner}. You earned that one.', '[smug] Fine, {winner}. Today was yours.'],
  },
  /** a new personal power record, said to family */
  'mem.react.record': {
    rex: ['[proud] {brother}, I hope you were watching!', '[proud] {sister}, new personal record!'],
    carlos: ['[excited] {grandmother}, did you see that number?', '[excited] {sister}, my best power ever!'],
    robin: ['[proud] {sister}, a new personal record. Write it down.', '[proud] {pet}, a personal record. Purr if impressed.'],
    joye: ['[smug] {friend}, did you see my best score ever?', '[happy] {brother}, personal record. Tell everyone.'],
  },

  // ---- callbacks to older memories (one per opening) ----------------------------------------------------------------
  'mem.callback.competition': {
    rex: ['[proud] Remember {memory}? Time for a sequel.', '[determined] {memory}. I want that feeling again.'],
    carlos: ['[happy] Remember {memory}? I want that feeling again!', '[excited] {memory}. Today, again!'],
    robin: ["[neutral] {memory}. I'd like to replicate it.", '[proud] {memory}. The data says I can do it again.'],
    joye: ['[smug] Remember {memory}? Classic me.', '[smug] {memory}. Still a classic.'],
  },
  'mem.callback.personal': {
    rex: ['[frustrated] Nobody mention {memory}. Please.', '[confused] I still think about {memory}.'],
    carlos: ['[happy] Remember {memory}? Ay, what a day.', '[happy] {memory}. The familia still talks about it.'],
    robin: ["[confused] I still haven't explained {memory}.", '[neutral] {memory}. I have a theory about it now.'],
    joye: ["[smug] {memory}? We don't talk about that.", '[happy] {memory}. Good times.'],
  },
  'mem.callback.emotional': {
    rex: ["[caring] I haven't forgotten {memory}.", '[determined] {memory}. That stays with me.'],
    carlos: ['[caring] I still think about {memory}.', '[caring] {memory}. That meant a lot.'],
    robin: ['[neutral] {memory} taught me something.', '[caring] {memory}. I keep thinking about it.'],
    joye: ['[caring] {memory}. That stayed with me.', "[neutral] {memory}. I don't say it often, but it mattered."],
  },
  'mem.callback.relationship': {
    rex: ['[smug] {other}, remember {memory}?', "[caring] {other}, I haven't forgotten {memory}."],
    carlos: ['[happy] {other}, remember {memory}? Good times!', '[caring] {other}, {memory}. Gracias, still.'],
    robin: ['[neutral] {other}, I still have notes on {memory}.', '[caring] {other}, {memory} was a good day.'],
    joye: ['[smug] {other}. {memory}. Never forget.', '[caring] {other}, remember {memory}? Me too.'],
  },
  'mem.callback.continuity': {
    rex: ["[determined] {memory}. That's still unfinished.", '[determined] {memory}. Today I settle it.'],
    carlos: ['[determined] {memory}. I have not forgotten!', '[caring] {memory}. Today we finish it.'],
    robin: ['[neutral] {memory}. An open question. Today, an answer.', '[determined] {memory}. Time to close that file.'],
    joye: ['[neutral] {memory}. Yeah, I remember.', "[determined] {memory}. Let's finish it."],
  },

  // ---- relationship moments (openings) -----------------------------------------------------------------------------
  /** someone encourages a struggling friend (or rival) */
  'mem.rel.encourage': {
    rex: ["[caring] {other}. Forget the last races. You've got this.", "[caring] Hey {other}. Don't tell anyone, but I believe in you."],
    carlos: ['[caring] {other}, amigo, today is your day!', "[caring] {other}, losing streaks end. Today's the day."],
    robin: ["[caring] {other}, don't let the last results discourage you.", '[caring] {other}, streaks are random. Yours is about to end.'],
    joye: ['[caring] {other}, relax. Your luck is due.', "[caring] {other}. Chin up. You're better than the results."],
  },
  /** someone helps another prepare */
  'mem.rel.help': {
    rex: ["[confident] {other}, I'll show you my training plan. Free of charge.", '[caring] {other}, warm up with me. Like a real athlete.'],
    carlos: ["[caring] {other}, I brought you Abuela's lucky soup.", '[caring] {other}, I saved you a seat at the family dinner.'],
    robin: ['[neutral] {other}, I analysed your last race. It was mostly bad luck.', '[caring] {other}, I made you a strategy chart. It has colours.'],
    joye: ['[smug] {other}, take my backup sunglasses. Confidence boost.', "[caring] {other}, I made you a playlist. It's very motivating."],
  },
  /** respect between rivals after the other won */
  'mem.rel.respect': {
    rex: ['[neutral] Okay, {other}. Last race was yours. Today is mine.', '[neutral] Fine, {other}. You were good. Today I am better.'],
    carlos: ['[happy] {other}, you were great last time. Today, me!', '[happy] Felicidades again, {other}. Now watch me.'],
    robin: ['[neutral] {other}, your last result was excellent. It ends today.', '[neutral] Credit to {other}. Now, the rematch.'],
    joye: ['[neutral] Respect, {other}. Now let me win.', "[smug] {other}, nice win last time. Don't get used to it."],
  },
  /** a friendly bet */
  'mem.rel.bet': {
    rex: ['[smug] {other} and I made a bet. Loser buys {food}.', "[smug] Bet's on, {other}. Loser polishes my trophies."],
    carlos: ['[excited] {other} and I made a bet! Loser cooks dinner!', '[happy] {other} bet against me. Big mistake, amigo.'],
    robin: ['[neutral] {other} and I have a wager. I calculated the odds.', '[smug] {other} bet against me. I accepted. Data favours me.'],
    joye: ["[smug] {other} and I made a bet. Loser can't wear sunglasses.", '[smug] Bet with {other}. Loser buys pizza.'],
  },
  /** answering encouragement or help */
  'resp.thanks': {
    rex: ['[surprised] ...Thanks. Weird, but thanks.', "[neutral] Okay. That helps. Don't make it a thing."],
    carlos: ['[happy] Gracias, amigo. Today feels different!', '[caring] Gracias! You are a true friend.'],
    robin: ['[surprised] Thank you. That was statistically kind.', '[caring] Thank you. I needed that data point.'],
    joye: ['[happy] Thanks. That actually helps.', '[caring] Thanks. Seriously. Cool of you.'],
  },

  // ---- story-arc beats ---------------------------------------------------------------------------------------------
  /** Learning to accept defeat: excuses → doubt → acknowledging the others */
  'mem.arc.accept-defeat.0': {
    rex: ["[frustrated] I didn't lose. The track was tilted.", '[angry] Those losses? Bad luck. Pure bad luck.'],
    carlos: ['[frustrated] My lucky charm was asleep. That is why.', '[frustrated] Bad luck, amigos. Only bad luck.'],
    robin: ['[frustrated] My losses were measurement errors.', '[frustrated] The model was right. Reality was wrong.'],
    joye: ['[smug] I lost on purpose. Keeping it interesting.', "[smug] I wasn't really trying. Obviously."],
  },
  'mem.arc.accept-defeat.1': {
    rex: ["[sad] Okay. Maybe it wasn't only the track.", "[confused] {losses} losses. Maybe it's not bad luck."],
    carlos: ['[sad] Maybe the charm is fine. Maybe it is me.', '[confused] {losses} in a row. Ay, maybe I need a plan.'],
    robin: ['[confused] {losses} losses. The error may be mine.', "[sad] Perhaps my model isn't perfect."],
    joye: ['[confused] {losses} losses. Maybe I should try.', '[sad] Okay. Losing is less cool than I thought.'],
  },
  'mem.arc.accept-defeat.2': {
    rex: ['[neutral] Fine. The others got better. So will I.', '[determined] They earned those wins. Now I earn mine.'],
    carlos: ['[determined] They were better. Now I work harder!', '[caring] Everyone got stronger. Me too, I hope.'],
    robin: ['[neutral] My rivals improved. I must adapt.', '[determined] Accepting the data. Changing the approach.'],
    joye: ['[neutral] They were better. Respect. Now watch.', '[determined] Okay. Time to actually try.'],
  },
  /** The perfect strategy: attempt after attempt */
  'mem.arc.perfect-strategy': {
    rex: ['[confident] Training plan number {attempt}. This one works.', '[determined] Plan {attempt}. No more experiments.'],
    carlos: ['[excited] Strategy number {attempt}! This one has salsa.', '[determined] Plan {attempt}, amigos. Abuela approved it.'],
    robin: ['[confident] Strategy attempt {attempt}. This time the formula is perfect.', '[excited] I fixed the formula. Again. Attempt {attempt}.'],
    joye: ['[smug] Strategy {attempt}: stay cool, collect orbs.', '[confident] Plan {attempt}. I wrote it on a napkin.'],
  },
  /** Defending the championship */
  'mem.arc.defend-title': {
    rex: ['[confident] {wins} wins. Nobody takes my crown.', '[smug] Still on top. {wins} wins and counting.'],
    carlos: ['[proud] {wins} wins! The familia wants more.', '[determined] {wins} wins. I defend them all!'],
    robin: ['[proud] {wins} wins. The leaderboard is mine to defend.', '[confident] {wins} wins. Defending the lead, mathematically.'],
    joye: ['[smug] {wins} wins. Defending them looks easy.', '[confident] Top of the table. {wins} wins. Stay cool.'],
  },
  /** Race to a number of wins between two characters */
  'mem.arc.race-to': {
    rex: ["[determined] First to {target} wins. {other} won't get there before me.", '[smug] {target} wins. Me first, {other}.'],
    carlos: ['[determined] {target} wins, {other}. A race inside the race!', '[excited] {other}, first to {target}. Vamos!'],
    robin: ['[neutral] {other} and I: first to {target} wins. I like my odds.', '[determined] {target} wins. {other} is close. Too close.'],
    joye: ['[smug] {other} wants {target} wins first. Cute.', '[confident] First to {target}, {other}. Easy.'],
  },
  /** Unexpected friendship */
  'mem.arc.friendship': {
    rex: ['[caring] {other} had my back last time. I owe one.', '[neutral] {other} helped me. Weird. Nice, though.'],
    carlos: ['[caring] {other} helped me last time. Today I return the favour.', '[happy] {other} is a true amigo now.'],
    robin: ["[caring] {other} told me to relax. I'm... trying.", '[caring] {other} helped me. I want to help back.'],
    joye: ['[caring] {other} was there for me. Now I am for {other}.', "[happy] {other} and me? Friends now. Don't spread it."],
  },
};

/** hooks for memory stories (the question before the race) */
export const MEMORY_HOOKS: Record<string, string[]> = {
  promise: ['Can {focus} finally keep the promise to {recipient}?', 'Will {focus} keep the promise today?'],
  'promise-close': ['Is today the day {focus} keeps the promise?', 'Almost last time. Today, {focus}?'],
  callback: ['Can {focus} do it again?', 'Will history repeat for {focus}?'],
  encourage: ["Is today {focus}'s day?", 'Can {focus} finally turn it around?'],
  help: ['Will the help pay off for {focus}?', 'Can {focus} win with a little help?'],
  respect: ['Can {focus} answer back today?', 'Will {focus} take it back?'],
  bet: ['Who wins the bet?', 'Who pays up today?'],
  'accept-defeat': ['Can {focus} win again?', 'Is {focus} ready to win again?'],
  'perfect-strategy': ['Will the new strategy work?', 'Is attempt {attempt} the one?'],
  'defend-title': ['Can {focus} stay on top?', 'Can anyone catch {focus}?'],
  'race-to': ['Who reaches {target} wins first?', '{focus} or {other}: first to {target}?'],
  friendship: ['Will the friendship pay off?', 'Can {focus} return the favour?'],
};

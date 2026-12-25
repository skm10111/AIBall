/**
 * Power Quest Arena: all dialogue content, kept apart from the race logic. Adding a variation means adding an
 * entry here: the dialogue manager (dialogue.ts) picks conversations by trigger, book, activating character and
 * target, and never needs to change for new lines.
 *
 * The cast: Rex (USA) overconfident and sarcastic · Carlos (Mexico) friendly, street-smart, a dealmaker ·
 * Robin (Germany) clever, logical, brutally honest · Joye (Italy) charming, flirty, cheerfully confused.
 */
import type { BookId } from './books';
import type { CharKey } from './characters';

export type DialogueTrigger =
  /** a book took effect (for Swap: a real position swap) */
  | 'book'
  /** Book of Swap with nobody ahead: the speed-boost instead */
  | 'book-swap-boost'
  /** a hostile book was stopped by a Valhalla shield (any hostile book unless `book` is set) */
  | 'book-blocked';

export interface DialogueLineDef {
  who: CharKey;
  text: string;
  /** seconds on screen (default: from the length of the line) */
  dur?: number;
}

export interface Conversation {
  id: string;
  trigger: DialogueTrigger;
  book?: BookId;
  /** the character whose book it is */
  actor: CharKey;
  /** the character the book acted on (targeted books only) */
  target?: CharKey;
  lines: DialogueLineDef[];
}

/** priorities, highest first (a higher priority may interrupt a lower one) */
export const PRIORITY = { finish: 100, attack: 80, activation: 60, position: 40, chatter: 20 } as const;

/** books that act on one rival (dialogue must name the right victim) */
export const TARGETED: ReadonlySet<BookId> = new Set<BookId>(['theft', 'doom', 'swap']);
/** books that act on every rival */
export const AREA: ReadonlySet<BookId> = new Set<BookId>(['time', 'chaos']);

const c = (id: string, trigger: DialogueTrigger, book: BookId | undefined, actor: CharKey, target: CharKey | undefined, ...lines: Array<[CharKey, string]>): Conversation => ({
  id,
  trigger,
  book,
  actor,
  target,
  lines: lines.map(([who, text]) => ({ who, text })),
});

export const CONVERSATIONS: readonly Conversation[] = [
  // ---- Book of Twins ----
  c('twins-rex', 'book', 'twins', 'rex', undefined, ['rex', 'Finally, someone as talented as me!'], ['robin', 'Great. Twice the disappointment.']),
  c('twins-carlos', 'book', 'twins', 'carlos', undefined, ['carlos', 'One Carlos for the race, one for America!'], ['rex', "America wasn't ready for even one."]),
  c(
    'twins-robin',
    'book',
    'twins',
    'robin',
    undefined,
    ['robin', 'At last, someone competent.'],
    ['joye', 'You guys look like twins!'],
    ['robin', 'Incredible observation, Joye.'],
  ),
  c('twins-joye', 'book', 'twins', 'joye', undefined, ['joye', 'Hey, handsome!'], ['rex', "That's your clone."], ['joye', "I know. He's gorgeous!"]),

  // ---- Book of Theft (attacker → victim) ----
  c(
    'theft-rex-carlos',
    'book',
    'theft',
    'rex',
    'carlos',
    ['rex', "I'll be taking that!"],
    ['carlos', 'Take my taco, but give me back my skill!'],
    ['rex', 'Make it two tacos.'],
    ['carlos', 'You negotiate like my landlord.'],
  ),
  c(
    'theft-carlos-rex',
    'book',
    'theft',
    'carlos',
    'rex',
    ['carlos', 'Thank you for your generous donation.'],
    ['rex', "I didn't donate anything!"],
    ['carlos', 'And yet, here we are.'],
  ),
  c('theft-robin-joye', 'book', 'theft', 'robin', 'joye', ['robin', "I'll put this to better use."], ['joye', 'Wait, I had a skill?'], ['robin', 'Exactly my point.']),
  c(
    'theft-joye-robin',
    'book',
    'theft',
    'joye',
    'robin',
    ['joye', 'Look what I found!'],
    ['robin', 'You stole that from me!'],
    ['joye', "Found, stolen... let's not ruin the moment."],
  ),

  // ---- Book of Wings ----
  c('wings-rex', 'book', 'wings', 'rex', undefined, ['rex', 'See you losers down there!'], ['robin', 'You still have to land.'], ['rex', "That's a problem for future Rex."]),
  c(
    'wings-carlos',
    'book',
    'wings',
    'carlos',
    undefined,
    ['carlos', 'America, here I come!'],
    ['rex', "Carlos, that's the next checkpoint."],
    ['carlos', 'Every journey starts somewhere, amigo.'],
  ),
  c(
    'wings-robin',
    'book',
    'wings',
    'robin',
    undefined,
    ['robin', 'Goodbye, gentlemen.'],
    ['joye', 'Wait! Can you see my house from there?'],
    ['robin', "I don't even know where you live."],
  ),
  c('wings-joye', 'book', 'wings', 'joye', undefined, ['joye', "Guys! I'm flying!"], ['rex', 'Congratulations, Captain Obvious.'], ['joye', 'Captain Joye. I like that!']),

  // ---- Book of Doom (attacker → the race leader) ----
  c('doom-rex-robin', 'book', 'doom', 'rex', 'robin', ['rex', "How's first place treating you?"], ['robin', 'I suddenly weigh a thousand kilos.'], ['rex', 'So... not great?']),
  c(
    'doom-carlos-rex',
    'book',
    'doom',
    'carlos',
    'rex',
    ['carlos', 'Hey, amigo! Wait for me!'],
    ['rex', 'What did you do to me?!'],
    ['carlos', "Friendship shouldn't be a long-distance relationship."],
  ),
  c(
    'doom-robin-joye',
    'book',
    'doom',
    'robin',
    'joye',
    ['robin', "You're slowing down now."],
    ['joye', 'Is it because of my muscles?'],
    ['robin', 'Yes, Joye. Your imaginary muscles.'],
  ),
  c('doom-joye-rex', 'book', 'doom', 'joye', 'rex', ['joye', 'Rex, you look heavier.'], ['rex', 'YOU DID THIS!'], ['joye', 'Oh! Then you look great.']),

  // ---- Book of Valhalla ----
  c('valhalla-rex', 'book', 'valhalla', 'rex', undefined, ['rex', 'Come on! Hit me!'], ['carlos', 'Are you sure?'], ['rex', "Actually, let's not test it."]),
  c(
    'valhalla-carlos',
    'book',
    'valhalla',
    'carlos',
    undefined,
    ['carlos', 'Nothing can hurt me now!'],
    ['robin', 'Your bank balance disagrees.'],
    ['carlos', 'Why would you say that, amigo?'],
  ),
  c(
    'valhalla-robin',
    'book',
    'valhalla',
    'robin',
    undefined,
    ['robin', 'Your attacks are now irrelevant.'],
    ['rex', 'Nobody likes a smartass.'],
    ['robin', "Fortunately, that's not a race requirement."],
  ),
  c('valhalla-joye', 'book', 'valhalla', 'joye', undefined, ['joye', "I'm protected!"], ['carlos', 'From everything?'], ['joye', 'Hopefully from my ex-girlfriends too.']),
  // a shield stops Rex's attack on Joye (any hostile book)
  c(
    'blocked-rex-joye',
    'book-blocked',
    undefined,
    'rex',
    'joye',
    ['rex', "What?! That should've worked!"],
    ['joye', 'You have to believe in yourself, buddy.'],
    ['rex', 'Stop helping me emotionally!'],
  ),

  // ---- Book of Fortune ----
  c(
    'fortune-rex',
    'book',
    'fortune',
    'rex',
    undefined,
    ['rex', 'Some people call it luck. I call it talent.'],
    ['robin', "It's literally called the Book of Fortune."],
    ['rex', 'Details, Robin. Details.'],
  ),
  c(
    'fortune-carlos',
    'book',
    'fortune',
    'carlos',
    undefined,
    ['carlos', 'Finally! Something good happens to me!'],
    ['rex', "Don't get emotional."],
    ['carlos', 'Let me have this moment, amigo.'],
  ),
  c(
    'fortune-robin',
    'book',
    'fortune',
    'robin',
    undefined,
    ['robin', 'Excellent. A rare outcome.'],
    ['joye', 'Are you happy?'],
    ['robin', 'Extremely.'],
    ['joye', "Your face didn't move."],
  ),
  c(
    'fortune-joye',
    'book',
    'fortune',
    'joye',
    undefined,
    ['joye', 'Guys, I think I got something special!'],
    ['robin', 'How did you manage that?'],
    ['joye', 'I closed my eyes.'],
    ['robin', 'Of course you did.'],
  ),

  // ---- Book of Haste ----
  c('haste-rex', 'book', 'haste', 'rex', undefined, ['rex', 'Catch me if you can!'], ['robin', "We weren't planning to."], ['rex', 'That sounded personal.']),
  c(
    'haste-carlos',
    'book',
    'haste',
    'carlos',
    undefined,
    ['carlos', 'Excuse me! Important Mexican coming through!'],
    ['rex', "What's so important?"],
    ['carlos', "I'll figure that out when I get there!"],
  ),
  c(
    'haste-robin',
    'book',
    'haste',
    'robin',
    undefined,
    ['robin', 'Finally, a respectable speed.'],
    ['joye', "You're going too fast!"],
    ['robin', "That's the general idea of racing."],
  ),
  c('haste-joye', 'book', 'haste', 'joye', undefined, ['joye', 'Guys! How do I stop?!'], ['rex', "You don't!"], ['joye', 'THAT FEELS LIKE IMPORTANT INFORMATION!']),

  // ---- Book of Time ----
  c('time-rex', 'book', 'time', 'rex', undefined, ['rex', 'Take your time, gentlemen!'], ['robin', 'I genuinely dislike you.'], ['rex', 'Put it in writing.']),
  c(
    'time-carlos',
    'book',
    'time',
    'carlos',
    undefined,
    ['carlos', 'Now you know how waiting for my visa feels.'],
    ['rex', "Carlos, it's only two seconds!"],
    ['carlos', 'Exactly. Imagine years, amigo!'],
  ),
  c(
    'time-robin',
    'book',
    'time',
    'robin',
    undefined,
    ['robin', 'Enjoy your temporary disadvantage.'],
    ['joye', 'Am I getting older or younger?'],
    ['robin', 'Neither.'],
    ['joye', "Then what's the point of time travel?"],
  ),
  c(
    'time-joye',
    'book',
    'time',
    'joye',
    undefined,
    ['joye', 'Why is everybody moving so slowly?'],
    ['rex', 'Because of your book!'],
    ['joye', 'Oh! I thought you guys were tired.'],
  ),

  // ---- Book of Swap (attacker → the ball just ahead) ----
  c(
    'swap-rex-carlos',
    'book',
    'swap',
    'rex',
    'carlos',
    ['rex', "Nice position. I'll take it."],
    ['carlos', 'At least ask me first!'],
    ['rex', 'Can I have your position?'],
    ['carlos', 'YOU ALREADY TOOK IT!'],
  ),
  c(
    'swap-carlos-rex',
    'book',
    'swap',
    'carlos',
    'rex',
    ['carlos', "Look at me! I'm the American now!"],
    ['rex', "That's not how it works!"],
    ['carlos', 'Let me enjoy it for five seconds.'],
  ),
  c(
    'swap-robin-joye',
    'book',
    'swap',
    'robin',
    'joye',
    ['robin', 'A necessary strategic adjustment.'],
    ['joye', "You could've just said excuse me."],
    ['robin', 'Excuse me.'],
    ['joye', "See? We're making progress."],
  ),
  c('swap-joye-rex', 'book', 'swap', 'joye', 'rex', ['joye', "Hey! I'm winning!"], ['rex', 'You stole my position!'], ['joye', "Don't be jealous of my success."]),
  // nobody ahead: the speed boost (a different trigger from a real swap)
  c('swap-boost-rex', 'book-swap-boost', 'swap', 'rex', undefined, ['rex', 'Nobody ahead? Obviously!']),
  c('swap-boost-carlos', 'book-swap-boost', 'swap', 'carlos', undefined, ['carlos', 'Nothing between me and my American dream!']),
  c('swap-boost-robin', 'book-swap-boost', 'swap', 'robin', undefined, ['robin', "Already in first place. Let's keep it that way."]),
  c(
    'swap-boost-joye',
    'book-swap-boost',
    'swap',
    'joye',
    undefined,
    ['joye', "Wait, nobody's ahead of me?"],
    ['robin', 'Correct.'],
    ['joye', "Are we sure I'm going the right way?"],
  ),

  // ---- Book of Chaos ----
  c(
    'chaos-rex',
    'book',
    'chaos',
    'rex',
    undefined,
    ['rex', 'I have a brilliant idea!'],
    ['robin', 'That sentence concerns me.'],
    ['carlos', 'Everybody hold on!'],
    ['rex', 'TOO LATE!'],
  ),
  c(
    'chaos-carlos',
    'book',
    'chaos',
    'carlos',
    undefined,
    ['carlos', 'Sorry, amigos! Nothing personal!'],
    ['rex', 'You just attacked all of us!'],
    ['carlos', 'Okay, a little personal.'],
  ),
  c('chaos-robin', 'book', 'chaos', 'robin', undefined, ['robin', 'Everything is under control.'], ['rex', "We're flying off the track!"], ['robin', 'Everything except that.']),
  c('chaos-joye', 'book', 'chaos', 'joye', undefined, ['joye', 'What does this book do?'], ['robin', "Joye, don't touch it!"], ['joye', 'Oops.'], ['carlos', 'I hate that word.']),
];

/**
 * The activating character's own line, used when no full conversation fits: a targeted book on a pair without a
 * written conversation, or a conversation whose other speakers are not in this race. Lines here never name a
 * victim, so they fit any target.
 */
export const ACTOR_LINES: Record<BookId, Record<CharKey, string[]>> = {
  twins: { rex: ['Finally, someone as talented as me!'], carlos: ['Two of me? Double the deals!'], robin: ['At last, someone competent.'], joye: ['Hey, handsome!'] },
  theft: {
    rex: ["I'll be taking that!", 'Finders keepers!'],
    carlos: ['Thank you for your generous donation.', 'Consider it a loan, amigo.'],
    robin: ["I'll put this to better use."],
    joye: ['Look what I found!'],
  },
  wings: { rex: ['See you losers down there!'], carlos: ['Next stop: somewhere better!'], robin: ['Goodbye, gentlemen.'], joye: ["Guys! I'm flying!"] },
  doom: {
    rex: ["How's first place treating you?"],
    carlos: ['Hey, amigo! Wait for me!'],
    robin: ["You're slowing down now."],
    joye: ['Oops. Did I do that to you?'],
  },
  valhalla: { rex: ['Come on! Hit me!'], carlos: ['Nothing can hurt me now!'], robin: ['Your attacks are now irrelevant.'], joye: ["I'm protected!"] },
  fortune: {
    rex: ['Some people call it luck. I call it talent.'],
    carlos: ['Finally! Something good happens to me!'],
    robin: ['Excellent. A rare outcome.'],
    joye: ['Guys, I think I got something special!'],
  },
  haste: { rex: ['Catch me if you can!'], carlos: ['Excuse me! Coming through!'], robin: ['Finally, a respectable speed.'], joye: ['Guys! How do I stop?!'] },
  time: {
    rex: ['Take your time, gentlemen!'],
    carlos: ['Slow down, amigos. Enjoy the view.'],
    robin: ['Enjoy your temporary disadvantage.'],
    joye: ['Why is everybody moving so slowly?'],
  },
  swap: {
    rex: ["Nice position. I'll take it."],
    carlos: ['Thanks for keeping my seat warm, amigo!'],
    robin: ['A necessary strategic adjustment.'],
    joye: ['Hey! New view!'],
  },
  chaos: { rex: ['I have a brilliant idea!'], carlos: ['Sorry, amigos! Nothing personal!'], robin: ['Everything is under control.'], joye: ['What does this book do?'] },
};

/** the victim's reaction to a targeted book that worked (generic: any attacker) */
export const VICTIM_LINES: Record<'theft' | 'doom' | 'swap', Record<CharKey, string[]>> = {
  theft: {
    rex: ["Hey! That's private property!"],
    carlos: ['At least leave me something, amigo!'],
    robin: ['That was completely unnecessary.'],
    joye: ['Wait! I was using that! I think.'],
  },
  doom: {
    rex: ['This is clearly cheating!'],
    carlos: ["I knew I shouldn't have eaten that last burrito."],
    robin: ['My weight-to-speed ratio is ruined!'],
    joye: ['Does this make me look fat?'],
  },
  swap: {
    rex: ['Hey! I was there first!'],
    carlos: ['Amigo! That was my spot!'],
    robin: ['That was rude and inefficient.'],
    joye: ['Wait, how did I get back here?'],
  },
};

/** a Valhalla shield stops an attack: the protected character's reaction */
export const BLOCK_LINES: Record<CharKey, string[]> = {
  rex: ['Not today, buddy!'],
  carlos: ['Return to sender, amigo!'],
  robin: ['Predictable and ineffective.'],
  joye: ['Wait, were you trying to hurt me?'],
};

/** race situations that are not books: one line from one character */
export type ChatterKind = 'go' | 'legendary' | 'mythical' | 'curse' | 'freefall' | 'theme-own' | 'theme-other' | 'behind' | 'ahead' | 'close' | 'first';

/** priority of each situation: finishing first is race completion, position talk sits above random chatter */
export const CHATTER_PRIORITY: Record<ChatterKind, number> = {
  go: PRIORITY.chatter,
  legendary: PRIORITY.chatter,
  mythical: PRIORITY.chatter,
  curse: PRIORITY.chatter,
  freefall: PRIORITY.chatter,
  'theme-own': PRIORITY.chatter,
  'theme-other': PRIORITY.chatter,
  behind: PRIORITY.position,
  ahead: PRIORITY.position,
  close: PRIORITY.position,
  first: PRIORITY.finish,
};

export const CHATTER: Record<CharKey, Record<ChatterKind, string[]>> = {
  rex: {
    go: ['I already won. This is just paperwork.', 'Try not to cry, guys.'],
    legendary: ['Legendary. Like me.', 'Was there ever any doubt?'],
    mythical: ['Mythical! Somebody film this!', "I'm basically unbeatable now."],
    curse: ["That one doesn't count.", 'The track is rigged!'],
    freefall: ['I meant to do that!', 'Totally part of my plan!'],
    'theme-own': ['Better. Everything I touch gets better.'],
    'theme-other': ['Who changed it? I was winning in that one.'],
    behind: ["I'm saving energy. It's called strategy.", 'The wind is against me!'],
    ahead: ['Is this even a race?', 'Victory speech in three... two...'],
    close: ["Back off, I'm busy winning!", 'Hands off the champion!'],
    first: ['Told you. Nobody listens.', 'Autographs later!'],
  },
  carlos: {
    go: ['Good luck, amigos! Not too much.', 'Deal: I win, you clap.'],
    legendary: ['What a bargain!', "I'd have paid double for this!"],
    mythical: ['Jackpot, amigos!', 'This is worth more than my car!'],
    curse: ['Can I return this? I have the receipt.', 'Bad deal. Very bad deal.'],
    freefall: ['Shortcut! I know all the shortcuts!', 'Hold on, amigos!'],
    'theme-own': ['New place, new opportunities!'],
    'theme-other': ['Nice view. How much is the rent?', 'Ooh, does this place have tacos?'],
    behind: ["I'm not slow, I'm being careful!", 'Save me a spot, amigos!'],
    ahead: ['See you at the finish, amigos!', 'Front row seat, finally!'],
    close: ['Careful with the sombrero, amigo!', 'Personal space costs extra.'],
    first: ['First! Somebody owes me tacos!', 'I made it first! Fiesta!'],
  },
  robin: {
    go: ['Try to follow the track this time.', "Statistically, I win. Let's begin."],
    legendary: ['Optimal choice. Obviously.', 'As calculated.'],
    mythical: ['Statistically unlikely. Personally deserved.', 'Finally, the universe makes sense.'],
    curse: ['This is objectively unfair.', 'I will be filing a complaint.'],
    freefall: ['Who turned off the floor?!', 'This defies every rule I know.'],
    'theme-own': ['An improvement. Barely.'],
    'theme-other': ['Who approved this colour scheme?', 'Unnecessary. Completely unnecessary.'],
    behind: ['This course was badly designed.', 'I am not losing. I am observing.'],
    ahead: ['Was there ever any competition?', "You're all very... slow."],
    close: ['Please stop touching me.', 'Two metres, people. Two metres!'],
    first: ['First. As predicted.', 'Efficient. Unlike everyone else.'],
  },
  joye: {
    go: ['Wait, which way is forward?', 'Hey there, track. Looking good.'],
    legendary: ["I don't know what it does, but I love it!", "Shiny! I'll take it!"],
    mythical: ['Is this good? It looks good. I look good.', 'I got a sparkly one!'],
    curse: ['Was that bad? It felt bad.', "Hey, I didn't order that!"],
    freefall: ['Is this the fun part?', "Wheee! Wait, where's the floor?"],
    'theme-own': ["I made it pretty! You're welcome."],
    'theme-other': ['Did we move? I love this place!', 'Wait, are we somewhere new?'],
    behind: ["Am I winning? I feel like I'm winning.", 'Guys? Is this a shortcut?'],
    ahead: ['Guys? Why is nobody next to me?', "I'm first? I'm first! How?"],
    close: ['Hey, nice to see you up close!', 'Easy, I just polished myself.'],
    first: ['I won? I won! What did I win?', 'Somebody tell me I did that on purpose.'],
  },
};

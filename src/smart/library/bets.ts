/**
 * The bets that carry an episode from the opening to the ending. Every bet is one complete little story: the offer
 * and the penalty before the race, what the two say about it on the track, and who pays after the result.
 * `other` offers the bet to the episode's focus character ({focus}); the goal is always the same and easy to
 * follow: the focus has to win today. Lines never mention a relative or a pet (those can be switched off).
 */
import type { CharKey, Emotion } from '../types';

export interface Bet {
  id: string;
  /** who offers the bet */
  other: CharKey;
  /** other: what the focus gets for winning (after a short bridge that answers the opener) */
  offer: string;
  /** other: what losing costs */
  forfeit: string;
  /** focus: takes the bet */
  accept: string;
  /** the question that leads into the race */
  hook: string;
  /** on the track, focus in front: [focus, other] */
  ahead: [string, string];
  /** on the track, focus behind: [other, focus] */
  behind: [string, string];
  /** after the race, focus won: [other pays, focus] */
  won: [string, string];
  /** after the race, focus lost: [other collects, focus] */
  lost: [string, string];
}

const b = (
  id: string,
  other: CharKey,
  offer: string,
  forfeit: string,
  accept: string,
  hook: string,
  ahead: [string, string],
  behind: [string, string],
  won: [string, string],
  lost: [string, string],
): Bet => ({ id, other, offer, forfeit, accept, hook, ahead, behind, won, lost });

export const BETS: readonly Bet[] = [
  // ---- Carlos
  b(
    'tacos',
    'carlos',
    'Win today and tacos are on me. All week!',
    'Then you wash every dish in my kitchen.',
    'Deal. Extra salsa, Carlos.',
    'Can {focus} win a week of free tacos?',
    ['Heat up the tacos, Carlos!', 'Slow down, the grill is still cold!'],
    ['Those dishes are waiting, {focus}!', "Don't touch that sponge yet!"],
    ['Okay, okay! One week of tacos, coming up.', 'First order: ten. With everything.'],
    ['The dishes are in the sink, {focus}. All of them.', 'How many plates do you even own?!'],
  ),
  b(
    'sombrero',
    'carlos',
    'Win today and you get to wear my sombrero.',
    'Then you dance in it. In front of everyone.',
    'Fine. Start brushing that hat.',
    'Can {focus} win the sombrero?',
    ['That sombrero is mine, Carlos!', 'Hands off the hat until the finish!'],
    ['Practise your dance, {focus}!', 'Nobody is dancing today!'],
    ['Here is my sombrero. Take good care of it.', 'It looks better on me. Obviously.'],
    ['Music, please! {focus} owes us a dance.', 'One song. And no filming!'],
  ),
  b(
    'duet',
    'carlos',
    'Win today and I stop singing before races.',
    'Then you sing with me. A duet!',
    'I will win just for the silence.',
    'Can {focus} stop Carlos from singing?',
    ['Enjoy your last song, Carlos!', 'My voice is only warming up!'],
    ['La la la! Learn the words, {focus}!', 'Please, anything but the duet!'],
    ['No more singing. My heart is broken.', 'My ears say thank you.'],
    ['Duet time, {focus}! You take the high notes.', 'Somebody unplug the microphone. Please.'],
  ),
  b(
    'bags',
    'carlos',
    'Win today and I carry your bags for a month.',
    'Then you carry mine. I pack a lot.',
    'I hope you have strong arms, Carlos.',
    "Will {focus} end up carrying Carlos's bags?",
    ['My bags are heavy, Carlos!', 'I still have time to catch you!'],
    ['I packed three extra suitcases, {focus}!', 'Unpack them. I am coming!'],
    ['So, where do you want the bags?', 'Top floor. The lift is broken.'],
    ['Careful with that one. It is full of pans.', 'Why do you travel with pans?!'],
  ),
  b(
    'charm',
    'carlos',
    'Win today and you keep my lucky charm.',
    'Then you admit that luck is real. Out loud!',
    'Say goodbye to your charm.',
    'Can {focus} win the lucky charm?',
    ['Your charm is changing owners, Carlos!', 'It still works for me! I think!'],
    ['Feel that, {focus}? That is luck!', 'That was just a bad corner!'],
    ['Take the charm. It clearly likes you better.', 'I never needed it. But thanks.'],
    ['Go on, {focus}. Tell everybody about luck.', 'Fine. It exists. Happy now?'],
  ),
  // ---- Robin
  b(
    'invention',
    'robin',
    'Win today and I repair your whole house.',
    'Then you test my next invention.',
    'Bring your big toolbox, Robin.',
    "Will {focus} have to test Robin's invention?",
    ['My sink is leaking, Robin. Get ready!', 'Premature. The race is not over.'],
    ['The invention is almost ready, {focus}.', 'Does it explode? Tell me it does not!'],
    ['Very well. Show me the broken sink.', 'And the door. And the roof. And the car.'],
    ['Helmet on, {focus}. Test one begins now.', 'Why do I need a helmet?!'],
  ),
  b(
    'coffee',
    'robin',
    'Win today and I make your coffee all month.',
    'Then you clean my laboratory. With a toothbrush.',
    'Two sugars, Robin.',
    'Can {focus} win a month of free coffee?',
    ['Start the coffee machine, Robin!', 'The water is not even warm yet.'],
    ['I have your toothbrush ready, {focus}.', 'Put it away. I can still do this!'],
    ['Your coffee. Very sweet, as agreed.', 'Best cup I ever raced for.'],
    ['Start with the floor. It is only slightly sticky.', 'Sticky with what, Robin?!'],
  ),
  b(
    'maths',
    'robin',
    'Win today and I admit my maths was wrong.',
    'Then you study statistics with me. All weekend.',
    'I want that apology in writing.',
    'Can {focus} prove Robin wrong?',
    ['How is the maths now, Robin?', 'An outlier. Nothing more.'],
    ['Bring a pencil this weekend, {focus}.', 'Keep your books closed!'],
    ['I made a mistake. There. I said it.', 'Louder. The back row missed it.'],
    ['Chapter one. Probability. Nine hundred pages.', 'This was never about the race, was it?'],
  ),
  b(
    'robot',
    'robin',
    'Win today and you name my next robot.',
    'Then the robot gets your name. And your job.',
    'I already have a terrible name in mind.',
    'Will a robot take the place of {focus}?',
    ['I picked a robot name, Robin!', 'Please, nothing silly!'],
    ['The robot is learning your job, {focus}.', 'Tell it to stop learning!'],
    ['So. What is the robot called?', 'Toaster. Just to annoy you.'],
    ['Meet your replacement. It never complains.', 'Can it at least make breakfast?'],
  ),
  b(
    'lecture',
    'robin',
    'Win today and I stay quiet for a whole day.',
    'Then you listen to my lecture. Three hours.',
    'Silence sounds perfect.',
    "Can {focus} escape Robin's lecture?",
    ['I can already hear the silence, Robin!', 'I am still talking, as you notice.'],
    ['I added forty slides, {focus}.', 'Delete them. I am catching up!'],
    ['My last words until tomorrow: well raced.', 'Shh. It has started.'],
    ['Slide one of two hundred. Sit down, {focus}.', 'Somebody bring me a pillow.'],
  ),
  // ---- Joye
  b(
    'shades',
    'joye',
    'Win today and my sunglasses are yours.',
    'Then I pick your outfit for a week.',
    'Easy. I look great in shades.',
    "Can {focus} win Joye's sunglasses?",
    ['Those shades are mine, Joye!', 'Careful, they are too cool for you!'],
    ['I am thinking pink for you, {focus}.', 'Nobody said anything about pink!'],
    ['Take them. But wear them with style.', "I can't see a thing. Worth it."],
    ['Day one: glitter. Lots of glitter.', 'I would rather race again.'],
  ),
  b(
    'pizza',
    'joye',
    'Win today and pizza is on me. Any toppings.',
    'Then you deliver my pizza. On foot.',
    'Large. Extra cheese.',
    'Can {focus} win the free pizza?',
    ['Call the pizzeria, Joye!', 'I am still choosing my own toppings!'],
    ['I live on the fifth floor, {focus}!', 'I am not climbing those stairs!'],
    ['One giant pizza for the winner. My treat.', 'You may have one slice. One.'],
    ['My pizza is getting cold, {focus}. Run!', 'There had better be a tip.'],
  ),
  b(
    'playlist',
    'joye',
    'Win today and you choose the music all week.',
    'Then you dance to mine. Every morning.',
    'Prepare your ears, Joye.',
    'Can {focus} win control of the music?',
    ['New playlist coming, Joye!', 'Please, no marching bands!'],
    ['Morning dance at six, {focus}!', 'Six?! I have to win this!'],
    ['The speaker is yours. Be gentle.', 'Volume up. All the way.'],
    ['Six in the morning. Bring dancing shoes.', 'My knees hate this already.'],
  ),
  b(
    'cheer',
    'joye',
    'Win today and I am your official cheerleader.',
    'Then you wear my face on a T-shirt.',
    'I hope you own pom-poms.',
    "Will {focus} have to wear Joye's face?",
    ['Start cheering, Joye!', 'My pom-poms are still in the bag!'],
    ['The T-shirt is printed, {focus}!', 'Why was it ready so fast?!'],
    ['Go, {focus}, go! There. I cheered.', 'With more feeling, please.'],
    ['It is your size. And it glows in the dark.', 'My own mirror is laughing at me.'],
  ),
  b(
    'laundry',
    'joye',
    'Win today and I do your laundry for a month.',
    'Then you do mine. I own forty jackets.',
    'I hope you like folding.',
    "Will {focus} end up doing Joye's laundry?",
    ['I have a mountain of laundry, Joye!', "I don't even know how to fold!"],
    ['Jacket number one is waiting, {focus}!', 'Let it wait!'],
    ['Fine. Which button starts the washing machine?', 'The big one. This will be fun.'],
    ['Silk on the left. Leather on the right.', 'Who needs this many jackets?!'],
  ),
  // ---- Rex
  b(
    'polish',
    'rex',
    'Win today and I polish your trophy myself.',
    'Then you clean my whole gym. Every corner.',
    'Bring a soft cloth, Rex.',
    "Will Rex have to polish {focus}'s trophy?",
    ['Find your polishing cloth, Rex!', 'Never! I polish only my own!'],
    ['My gym is very dusty, {focus}!', 'It can stay dusty!'],
    ['There. Shiny. Tell nobody about this.', 'You missed a spot, Rex.'],
    ['Start with the sweaty mats, {focus}.', 'When did you last open a window?!'],
  ),
  b(
    'pushups',
    'rex',
    'Win today and I do a hundred push-ups.',
    'Then you join my training. At five a.m.',
    'Start stretching, Rex.',
    'Can {focus} make Rex do a hundred push-ups?',
    ['Warm up those arms, Rex!', 'Save your breath for the track!'],
    ['Set your alarm for five, {focus}!', "I don't even have an alarm!"],
    ['Ninety-eight. Ninety-nine. Happy now?', 'I lost count. Start again.'],
    ['Good morning, {focus}! Ten laps. Go!', 'The sun is not even up, Rex!'],
  ),
  b(
    'burger',
    'rex',
    'Win today and I buy you a giant burger.',
    'Then you cook mine. With bacon.',
    'Triple cheese, Rex.',
    'Can {focus} win the giant burger?',
    ['Order my burger, Rex!', 'The kitchen is closed for you!'],
    ['I like my burger medium, {focus}!', 'Go order your own!'],
    ["One huge burger. Don't get used to it.", 'And fries, Rex. Winners get fries.'],
    ["Where is my burger, {focus}? I'm starving.", 'Coming up. Slightly burnt.'],
  ),
  b(
    'boss',
    'rex',
    'Win today and I say something nice about you.',
    'Then you call me Boss for a week.',
    'This I have to hear.',
    'Will {focus} have to call Rex the boss?',
    ['Write my compliment, Rex!', "I can't think of a single one!"],
    ['Say it with me, {focus}: Boss!', 'That word is not coming out!'],
    ['You were... not terrible today.', 'Somebody frame that.'],
    ['I am waiting, {focus}. One little word.', 'Good race... Boss. Ugh.'],
  ),
  b(
    'cap',
    'rex',
    'Win today and I wear your colours.',
    'Then you wear my cap. And smile.',
    'My colours will suit you, Rex.',
    "Will Rex have to wear {focus}'s colours?",
    ['Your new outfit is ready, Rex!', 'I would rather race backwards!'],
    ['My cap will look great on you, {focus}!', 'Keep it on your own head!'],
    ['I look ridiculous. No photos.', 'Too late. I took twelve.'],
    ['Cap on. Now smile. Bigger!', 'This is my smile. Take it or leave it.'],
  ),
];

/** where the focus stands before the race; the offer answers the opener with it */
export type BetMood = 'down' | 'up' | 'rival' | 'neutral';

/** the first words of the offer: they answer what the focus just said */
export const BRIDGES: Record<CharKey, Record<BetMood, string[]>> = {
  rex: {
    down: ['Then do something about it.', 'Complaining wins nothing. Try this.'],
    up: ['Big talk. Do it again.', 'You talk like a champion. Prove it.'],
    rival: ['Big words. Put something on it.', "You against me? Let's raise the stakes."],
    neutral: ['Enough talk. Make it interesting.', 'Nice story. Now race for something.'],
  },
  carlos: {
    down: ['Cheer up! I have an offer.', 'Ay, no sad faces! Listen.'],
    up: ['Easy to say! Shall we bet?', 'So sure? Then we bet!'],
    rival: ['Careful, I bite back. We bet!', 'You want a rival? Here is my offer.'],
    neutral: ['Ha! I like it. We bet!', "Vamos, let's make this fun."],
  },
  robin: {
    down: ['You need motivation. A wager.', 'The data can still change. A wager.'],
    up: ['Past results prove nothing. A wager.', 'Your confidence needs a test.'],
    rival: ['A rivalry requires stakes.', 'Let us measure this properly.'],
    neutral: ['Interesting. I propose a wager.', 'Unproven. Let us test it.'],
  },
  joye: {
    down: ["Aww, don't pout. Tiny bet?", 'Tough times. Here is a reason to win.'],
    up: ['Somebody is feeling fabulous. Tiny bet?', "Cute confidence. Let's test it."],
    rival: ["Ooh, spicy. Let's bet on it.", 'You and me? Then we play for something.'],
    neutral: ["Okay, now I'm curious. Tiny bet?", "You are funny. Let's play a game."],
  },
};

/** the focus asks what losing costs, in their own voice */
export const ASKS: Record<CharKey, string[]> = {
  rex: ["And if I lose? Which I won't.", 'What if I lose? Hypothetically.', 'And if I lose? Just asking.'],
  carlos: ['Ay. And if I lose?', 'Wait, what if I lose?', 'And what happens if I lose?'],
  robin: ['And in case I lose?', 'Define the penalty for losing.', 'And if the result disagrees?'],
  joye: ['Fun! And if I lose?', 'Hmm. What if I lose?', 'And if I lose? Be nice.'],
};

export const ASK_EMOTION: Record<CharKey, Emotion> = { rex: 'smug', carlos: 'nervous', robin: 'neutral', joye: 'happy' };

// Would You Rather dilemmas, drawing words and spy-grid words. Server-only.

export const DILEMMAS: [string, string][] = [
  ['Unlimited free biryani for life', 'Unlimited free pizza for life'],
  ['Be able to fly', 'Be invisible whenever you like'],
  ['Watch only Bollywood films forever', 'Watch only Hollywood films forever'],
  ['Live without music', 'Live without movies'],
  ['Always be 10 minutes late', 'Always be 30 minutes early'],
  ['Have a personal chef', 'Have a personal driver'],
  ['Speak every language fluently', 'Play every musical instrument'],
  ['Celebrate Diwali on a beach', 'Celebrate Diwali in the mountains'],
  ['Give up chai forever', 'Give up coffee forever'],
  ['Travel 100 years into the past', 'Travel 100 years into the future'],
  ['Never use social media again', 'Never watch TV or streaming again'],
  ['Be a famous actor', 'Be a famous cricketer'],
  ['Have a rewind button for your life', 'Have a pause button for your life'],
  ['Eat only street food', 'Eat only at fancy restaurants'],
  ['Sing every word you say', 'Dance every step you take'],
  ['Live in a treehouse', 'Live on a houseboat'],
  ['Win a huge lottery', 'Live twice as long'],
  ['Own a pet dragon', 'Own a pet unicorn'],
  ['Know the ending of every film before watching', 'Never get to see how any film ends'],
  ['Explore outer space', 'Explore the deep ocean'],
  ['Fight one horse-sized duck', 'Fight a hundred duck-sized horses'],
  ['Have super strength', 'Have super speed'],
  ['Read minds', 'See the future'],
  ['Never eat sweets again', 'Never eat spicy food again'],
  ['No AC in the summer', 'No heater in the winter'],
  ['Have a photographic memory', 'Be able to fall asleep instantly, anywhere'],
  ['Always wear ethnic wear', 'Always wear pyjamas'],
  ['Be the funniest person in the room', 'Be the smartest person in the room'],
  ['Free flights for life', 'Free hotel stays for life'],
  ['Get every new phone free', 'Get every streaming service free'],
  ['A superhero with a silly power', 'A villain with an awesome power'],
  ['Eat golgappe at every meal', 'Never eat golgappe again'],
  ['Always win at antakshari', 'Always win at carrom'],
  ['Have your life narrated by a cricket commentator', 'Have your life narrated like a nature documentary'],
  ['Live in Goa', 'Live in the Himalayas'],
  ['See real dinosaurs', 'Watch the pyramids being built'],
  ['Have endless patience', 'Have endless energy'],
  ['Only eat sweets for a week', 'Only eat savoury snacks for a week'],
  ['Talk to animals', 'Talk to plants'],
  ['Have a teleporter', 'Have a time machine'],
  ['Be stuck in traffic for 3 hours', 'Be stuck in an airport queue for 3 hours'],
  ['Win every argument', 'Win every board game'],
];

export const DRAW_WORDS: string[] = [
  'diya', 'rangoli', 'firecracker', 'lantern', 'laddoo', 'sparkler', 'gift box', 'candle', 'fireworks', 'sweets box',
  'elephant', 'peacock', 'cricket bat', 'auto rickshaw', 'chai', 'samosa', 'kite', 'umbrella', 'bicycle', 'guitar',
  'rocket', 'robot', 'pizza', 'banana', 'giraffe', 'octopus', 'snowman', 'castle', 'rainbow', 'volcano',
  'lighthouse', 'anchor', 'airplane', 'train', 'butterfly', 'spider', 'ladder', 'scissors', 'toothbrush', 'headphones',
  'camera', 'laptop', 'crown', 'sunglasses', 'mango', 'coconut', 'cactus', 'tent', 'campfire', 'hammock',
  'owl', 'penguin', 'dolphin', 'shark', 'whale', 'crocodile', 'snake', 'turtle', 'rabbit', 'carrot',
  'pumpkin', 'mushroom', 'strawberry', 'watermelon', 'ice cream', 'cupcake', 'birthday cake', 'balloon', 'magnet', 'compass',
  'telescope', 'microscope', 'hourglass', 'key', 'lock', 'bell', 'drum', 'flute', 'trophy', 'medal',
  'football', 'basketball', 'skateboard', 'surfboard', 'parachute', 'helicopter', 'submarine', 'ship', 'bridge', 'windmill',
  'pyramid', 'igloo', 'moon', 'star', 'sun', 'cloud', 'lightning', 'tornado', 'island', 'palm tree',
  'sunflower', 'rose', 'leaf', 'apple', 'cherry', 'grapes', 'pineapple', 'egg', 'chicken', 'cow',
  'horse', 'camel', 'lion', 'tiger', 'monkey', 'zebra', 'frog', 'fish', 'crab', 'bee',
  'dinosaur', 'dragon', 'ghost', 'alien', 'mermaid', 'wizard', 'pirate', 'ninja', 'astronaut', 'clown',
  'mirror', 'clock', 'phone', 'television', 'bed', 'chair', 'door', 'window', 'stairs', 'envelope',
  'pencil', 'book', 'glasses', 'hat', 'shoe', 'sock', 'ring', 'backpack', 'wallet', 'traffic light',
  'snail', 'spoon', 'teapot', 'popcorn', 'hot dog', 'sandwich', 'dosa', 'jalebi', 'swing', 'kettle',
];

export const SPY_WORDS: string[] = [
  'APPLE', 'BANK', 'BAT', 'BEACH', 'BEAR', 'BED', 'BELL', 'BERRY', 'BOARD', 'BOLT', 'BOOK', 'BOOT', 'BOW', 'BOX',
  'BRIDGE', 'BRUSH', 'BUG', 'BUTTON', 'CAKE', 'CAMP', 'CANDLE', 'CAP', 'CAR', 'CARD', 'CASTLE', 'CAT', 'CELL',
  'CHAIR', 'CHANGE', 'CHECK', 'CHEST', 'CIRCLE', 'CIRCUS', 'CLIFF', 'CLOCK', 'CLOUD', 'COAT', 'CODE', 'COLD',
  'COMIC', 'COOK', 'COPPER', 'COTTON', 'COURT', 'CRANE', 'CRICKET', 'CROWN', 'CYCLE', 'DANCE', 'DATE', 'DAY',
  'DECK', 'DESERT', 'DIAMOND', 'DICE', 'DISH', 'DOCTOR', 'DOG', 'DRAFT', 'DRAGON', 'DRESS', 'DRILL', 'DROP',
  'DRUM', 'DUCK', 'EAGLE', 'EARTH', 'EGG', 'ELEPHANT', 'ENGINE', 'EYE', 'FACE', 'FAIR', 'FALL', 'FAN', 'FENCE',
  'FESTIVAL', 'FIELD', 'FIGURE', 'FILE', 'FILM', 'FIRE', 'FISH', 'FLAG', 'FLUTE', 'FLY', 'FOOT', 'FORK', 'FROG',
  'GAME', 'GHOST', 'GIANT', 'GLASS', 'GLOVE', 'GOLD', 'GRASS', 'GREEN', 'GUITAR', 'HAND', 'HEAD', 'HEART',
  'HOLE', 'HONEY', 'HOOK', 'HORN', 'HORSE', 'HOSPITAL', 'HOTEL', 'ICE', 'IRON', 'ISLAND', 'JACK', 'JAM', 'JET',
  'JUNGLE', 'KEY', 'KING', 'KITE', 'KNIFE', 'LAB', 'LANTERN', 'LAP', 'LASER', 'LEAD', 'LEMON', 'LIGHT', 'LINE',
  'LINK', 'LION', 'LOCK', 'LOG', 'MAGNET', 'MAIL', 'MANGO', 'MAP', 'MARCH', 'MASK', 'MATCH', 'MINE', 'MINT',
  'MONSOON', 'MOON', 'MOUSE', 'MUG', 'NAIL', 'NET', 'NIGHT', 'NINJA', 'NOTE', 'NUT', 'OCEAN', 'OIL', 'ORANGE',
  'ORGAN', 'PAN', 'PAPER', 'PARADE', 'PARK', 'PASS', 'PEACOCK', 'PEN', 'PEPPER', 'PIANO', 'PILOT', 'PIN',
  'PIPE', 'PIRATE', 'PIT', 'PLANE', 'PLATE', 'PLAY', 'POINT', 'POLE', 'POOL', 'PORT', 'POST', 'PRESS',
  'PYRAMID', 'QUEEN', 'RABBIT', 'RAIN', 'RICKSHAW', 'RING', 'ROBOT', 'ROCK', 'ROCKET', 'ROOT', 'ROSE', 'ROUND',
  'RULER', 'SALT', 'SATELLITE', 'SCALE', 'SCHOOL', 'SCREEN', 'SEAL', 'SHADOW', 'SHARK', 'SHIP', 'SHOE', 'SHOP',
  'SNOW', 'SOCK', 'SPACE', 'SPELL', 'SPICE', 'SPIDER', 'SPIKE', 'SPRING', 'SQUARE', 'STAR', 'STICK', 'STORM',
  'STRAW', 'SUGAR', 'SUIT', 'SWING', 'TABLE', 'TAIL', 'TAP', 'TEA', 'TICK', 'TIE', 'TIGER', 'TIME', 'TOOTH',
  'TORCH', 'TOWER', 'TRACK', 'TRAIN', 'TRIANGLE', 'TRIP', 'TRUNK', 'TUBE', 'UNICORN', 'VAN', 'VIOLIN',
  'VOLCANO', 'WALL', 'WATCH', 'WAVE', 'WEB', 'WHALE', 'WIND', 'WITCH', 'WORM', 'YARD',
];

/** Comma- or line-separated words, trimmed and de-duplicated. */
export function parseWordList(text: string, maxLen = 30): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const w = raw.replace(/\s+/g, ' ').trim();
    if (!w || w.length > maxLen) continue;
    const k = w.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out;
}

/** "Option A | Option B" lines. */
export function parseDilemmas(text: string): [string, string][] {
  return text
    .split(/\r?\n/)
    .map((l) => l.split('|').map((s) => s.trim()))
    .filter((p) => p.length === 2 && p[0]! && p[1]! && p[0]!.length <= 120 && p[1]!.length <= 120) as [string, string][];
}

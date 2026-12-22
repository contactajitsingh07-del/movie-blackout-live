// Run `node scripts/generate-rebus.mjs` with Playwright Chromium installed.
// On Windows you can also set REBUS_BROWSER_CHANNEL=msedge to use installed Edge.
import { access, mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const puzzles = [
  ['Think outside the box', 'Easy', '<div class="word outside">THINK</div><div class="box"></div>', 'The word THINK sits to the left of an empty square, completely outside its border.', 'Where is the word in relation to the square?', ['Think out of the box', 'Thinking outside the box'], 'THINK is placed outside the outline of the box.'],
  ['Head over heels', 'Easy', '<div class="stack"><strong>HEAD</strong><span>HEELS</span></div>', 'HEAD is written directly above HEELS.', 'Describe how the two words are stacked.', [], 'HEAD is directly over HEELS.'],
  ['Read between the lines', 'Easy', '<div class="lined word">READ</div>', 'The word READ sits between two long horizontal lines.', 'The marks above and below are part of the clue.', ['Reading between the lines'], 'READ appears between the two drawn lines.'],
  ['Split personality', 'Easy', '<div class="split"><span>PERSON</span><span>ALITY</span></div>', 'PERSON and ALITY are on the same line with a large gap between them.', 'Put the two halves back together, then describe what happened to the word.', ['A split personality'], 'The word PERSONALITY is split in two.'],
  ['Man overboard', 'Easy', '<div class="stack"><strong>MAN</strong><span class="board">BOARD</span></div>', 'MAN sits directly above a plank labeled BOARD.', 'You might shout this on a ship.', [], 'MAN is positioned over BOARD.'],
  ['Under the weather', 'Easy', '<div class="stack weather"><div class="cloud"><i></i><i></i><i></i></div><span>YOU</span></div>', 'The word YOU is beneath a cloud with three lines of rain.', 'People say this when they feel a little ill.', ['Feeling under the weather'], 'YOU is underneath the raincloud.'],
  ['A fish out of water', 'Easy', '<div class="fish"><i></i></div><div class="bowl"><i></i></div>', 'A fish is to the left of a bowl that is half full of water.', 'Where is the fish compared with the water?', ['Fish out of water'], 'The fish is outside the bowl that holds the water.'],
  ['Back to square one', 'Medium', '<div class="tiles"><b>1</b><b>2</b><b>3</b></div><div class="return">⟵</div>', 'Three squares are labeled 1, 2, and 3. An arrow beneath them points from the third square back toward the first.', 'You say it when a plan fails and you have to start again.', ['Go back to square one'], 'The arrow points back to the first square.'],
  ['Time flies', 'Easy', '<div class="wing left"></div><div class="clock"><i></i><b></b></div><div class="wing right"></div>', 'An analog clock has a white wing on either side.', 'Imagine what the clock can do with its wings.', ['Time is flying'], 'A clock stands for time, and its wings let it fly.'],
  ['On second thought', 'Medium', '<div class="thoughts"><div>THOUGHT</div><div><small>ON</small>THOUGHT</div></div>', 'THOUGHT appears twice side by side. ON is written above the second occurrence.', 'Count the occurrences of the repeated word.', ['On second thoughts'], 'ON is placed on the second THOUGHT.'],
  ['Missing you', 'Medium', '<div class="alphabet"><span>R</span><span>S</span><span>T</span><b></b><span>V</span><span>W</span></div>', 'The letters R, S, T, a blank square, V, and W appear in that order.', 'Say the name of the absent letter aloud.', ['I miss you', 'Miss you'], 'The letter U is missing, and U sounds like “you.”'],
  ['Once in a blue moon', 'Medium', '<div class="moon"><i></i><b>ONCE</b></div>', 'ONCE is written inside a large blue moon with craters.', 'This expression describes something that rarely happens.', [], 'ONCE is inside a moon that is colored blue.'],
  ['Blood is thicker than water', 'Medium', '<div class="stack thickness"><strong>BLOOD</strong><span>WATER</span></div>', 'BLOOD is printed in heavy red letters above WATER in thin, outlined blue letters.', 'Pay attention to the thickness of the letters.', ['Blood’s thicker than water'], 'The lettering for BLOOD is thicker than the lettering for WATER.'],
  ['Falling in love', 'Medium', '<div class="stairs"><span>L</span><span>O</span><span>V</span><span>E</span></div>', 'The letters L, O, V, and E are arranged in descending positions from left to right.', 'What are the letters doing as you read across?', ['Fall in love', 'Fell in love'], 'The letters in LOVE fall as you read from left to right.'],
  ['The writing on the wall', 'Medium', '<div class="wall"><span>WRITING</span></div>', 'The word WRITING is painted across a brick wall.', 'This phrase means there are clear signs of what will happen.', ['Writing on the wall'], 'WRITING is painted on a wall.'],
  ['Small talk', 'Medium', '<div class="small-talk">TALK</div>', 'The word TALK is printed in small type in the middle of a large blank space.', 'The size of the word is the clue.', [], 'TALK appears in small lettering.'],
  ['Two left feet', 'Hard', '<div class="feet"><div class="foot">L</div><div class="foot">L</div></div>', 'Two matching left footprints sit side by side, each marked L.', 'People who say this are often apologizing for their dancing.', ['Have two left feet'], 'Both footprints are marked as left feet.'],
  ['Spill the beans', 'Medium', '<div class="jar"><span>BEANS</span></div><div class="beans"><i></i><i></i><i></i><i></i><i></i></div>', 'An open jar labeled BEANS is tipped over, and five beans are scattered outside it.', 'It is also a way to ask someone to tell a secret.', ['Spilling the beans'], 'The beans have spilled from their jar.'],
  ['A drop in the bucket', 'Hard', '<div class="bucket"><i class="drop"></i></div>', 'A single small drop is drawn inside a large empty bucket.', 'The picture shows a tiny amount compared with what the container could hold.', ['Drop in the bucket'], 'A single drop sits inside the bucket.'],
  ['Put a sock in it', 'Hard', '<div class="word sock">I<span>SOCK</span>T</div>', 'The word SOCK is placed between a large I and a large T.', 'The letters at the edges make the word IT.', ['Stick a sock in it'], 'SOCK is placed inside the letters that spell IT.'],
  ['Three blind mice', 'Easy', '<div class="mice"><div class="mouse"><i></i></div><div class="mouse"><i></i></div><div class="mouse"><i></i></div></div>', 'Three identical mice stand in a row with black blindfolds across their eyes.', 'Think of a nursery rhyme.', ['3 blind mice', 'The three blind mice'], 'There are three mice, and their eyes are covered.'],
  ['Light at the end of the tunnel', 'Medium', '<div class="tunnel"><i></i></div>', 'A small, bright opening shines at the far end of a dark tunnel.', 'People use this phrase when a difficult stretch is almost over.', ['Light at the tunnel’s end', 'Light at the end of a tunnel'], 'A light is visible at the far end of the tunnel.'],
  ['Word of mouth', 'Easy', '<div class="lips"><span>WORD</span></div>', 'The letters WORD appear inside a pair of open lips.', 'How might you hear about a great restaurant from a friend?', ['By word of mouth'], 'WORD is coming from a mouth.'],
  ['On cloud nine', 'Easy', '<div class="stack cloud-nine"><strong>ON</strong><div class="cloud"><span>9</span></div></div>', 'ON is written above a blue cloud that contains the numeral 9.', 'This phrase describes feeling extremely happy.', ['On cloud 9', 'Cloud nine', 'Cloud 9'], 'ON is above a cloud labeled 9.'],
  ['Break the ice', 'Medium', '<div class="hammer"></div><div class="ice"><i></i></div>', 'A hammer is aimed at a blue ice cube with a zigzag crack across it.', 'This is also something you do to make strangers feel comfortable.', ['Breaking the ice', 'Broke the ice'], 'The hammer is breaking a cube of ice.'],
  ['Money talks', 'Easy', '<div class="bill">$</div><div class="talk-bubble">…</div>', 'A green banknote with a dollar sign has a speech bubble coming from it.', 'The banknote is doing something people normally do.', [], 'The speech bubble shows money talking.'],
  ['The elephant in the room', 'Easy', '<div class="room"><div class="elephant"><i></i><b></b><em></em></div></div>', 'An elephant stands inside a room with a window and a floor.', 'It means an obvious problem everyone is avoiding.', ['Elephant in the room'], 'The elephant is standing inside the room.'],
  ['The ball is in your court', 'Medium', '<div class="court"><div>YOUR<i></i></div></div>', 'A yellow tennis ball sits on the side of the court marked YOUR.', 'This expression means it is your turn to act or decide.', ['Ball is in your court', 'Ball in your court', 'The ball’s in your court'], 'The ball is on your side of the court.'],
  ['A needle in a haystack', 'Hard', '<div class="haystack"><i></i></div>', 'A thin silver sewing needle with an oval eye sticks out of a mound of straw.', 'It describes something very difficult to find.', ['Needle in a haystack'], 'The sewing needle is almost hidden inside the pile of hay.'],
  ['A penny for your thoughts', 'Hard', '<div class="penny">1¢</div><div class="thought-bubble">THOUGHTS</div>', 'A copper coin marked 1¢ is next to a cloud-shaped bubble labeled THOUGHTS.', 'Say this when you want to know what someone is thinking.', ['Penny for your thoughts', 'A penny for thoughts'], 'The one-cent coin represents a penny offered for someone’s thoughts.'],
  // The reviewed black-and-white cards already exist as PNGs in the asset directory.
  ['Rising economy', 'Easy', null, 'The letters E, C, O, N, O, M, Y get progressively larger and sit higher from left to right.', 'Look at the direction the letters move.', ['Growing economy', 'Economy on the rise'], 'The letters representing the economy rise across the card.'],
  ['Piece of cake', 'Easy', null, 'The word CAKE is visible only above a wavy cut through its letters.', 'People say this when something is easy to do.', ['Slice of cake'], 'Only a piece of the word CAKE remains.'],
  ['Forgive and forget', 'Hard', null, 'GIVE is printed in four rows on the left. GET is printed in four rows on the right.', 'Count how many times you see each word and say the number aloud.', [], 'Four GIVE sounds like forgive, and four GET sounds like forget.'],
  ['Downtown', 'Easy', null, 'The letters T, O, W, and N are stacked vertically from top to bottom.', 'It can mean the central part of a city.', [], 'The letters spelling TOWN run downward.'],
  ['Stepfather', 'Easy', null, 'FATHER sits on the top tread of a staircase.', 'The answer is a family relationship.', ['Stepdad'], 'FATHER is standing on a step.'],
  ['Get in shape', 'Easy', null, 'GET is centered inside the outline of a hexagon.', 'You might say this when starting a fitness routine.', ['Get into shape', 'Getting in shape'], 'GET sits inside a geometric shape.'],
  ['Breakfast', 'Easy', null, 'FA is on the left and ST is on the right, with a large blank space between them.', 'Think about what happened to the word FAST.', [], 'The word FAST has a break in the middle.'],
  ['Together forever', 'Hard', null, 'GETHER is written twice above a two-by-two grid of the word EVER.', 'Count the copies in each group, then read the counts aloud with the words.', [], 'Two GETHER sounds like together, and four EVER sounds like forever.'],
  ['Scrambled eggs', 'Easy', null, 'Six different arrangements of E, G, G, and S appear in a two-column grid.', 'Each group contains the same four letters.', ['Scramble the eggs'], 'The letters that spell EGGS are scrambled.'],
  ['Triangle', 'Medium', null, 'ANGLE is spelled across the top, vertically downward, and across the bottom. The three spellings share letters.', 'Count the number of times the same word appears.', [], 'Three occurrences of ANGLE give you tri-angle.'],
  ['Time to go', 'Easy', null, 'An alarm clock is beside two copies of GO, one above the other.', 'Say the number of copies of GO aloud.', ['Time 2 go', 'It’s time to go'], 'The alarm clock represents time, and two GO sounds like to go.'],
  ['24/7', 'Hard', null, 'The numeral 7 appears in six rows of four.', 'Count all the sevens. This phrase describes something that is always available.', ['Twenty-four seven', 'Around the clock'], 'There are 24 sevens in the grid.'],
  ['Working 9 to 5', 'Medium', null, 'The line reads 9, WORKING, 2, FIVE, in that order.', 'This is a common way to talk about a standard workday.', ['Working nine to five', 'Working 9 2 five', 'Work 9 to 5', '9 to 5', 'Nine to five'], 'WORKING appears between 9 and 2 FIVE, which sounds like “to five.”'],
  ['Trip around the world', 'Medium', null, 'The letters T, R, I, and P appear clockwise around a stylized globe.', 'Read the letters around the globe, beginning at the top.', ['A trip round the world', 'Travel around the world', 'Around the world'], 'The word TRIP is arranged around a picture of the world.'],
  ['Foreign language', 'Hard', null, 'The numeral 4 appears in the middle of LANGUAGE, between LANG and UAGE.', 'Read the numeral and its position aloud.', [], 'Four in LANGUAGE sounds like foreign language.'],
];

const retiredPositions = [5, 6, 7, 10, 12, 15, 16, 17, 18, 19, 20, 21, 22, 25, 30];
const defaultOrder = [1, 26, 39, 24, 3, 43, 27, 33, 31, 32, 11, 41, 29, 45, 2, 37, 44, 13, 42, 35, 36, 38, 34, 23, 9, 4, 40, 14, 28, 8];
const restyledDescriptions = new Map([
  [13, 'BLOOD is printed in thick black letters above WATER in thin, outlined letters.'],
  [24, 'ON is written above a cloud with the numeral 9 inside it.'],
  [26, 'A banknote with a dollar sign has a speech bubble coming from it.'],
  [28, 'A tennis ball sits on the side of the court marked YOUR.'],
  [29, 'A sewing needle with an oval eye sticks out of a mound of straw.'],
]);
if (defaultOrder.length !== puzzles.length - retiredPositions.length || defaultOrder.length !== new Set(defaultOrder).size
  || defaultOrder.some((position) => !puzzles[position - 1] || retiredPositions.includes(position))) {
  throw new Error('The default order must contain every active puzzle once.');
}
const width = 840;
const height = 420;
const reviewedCardHeight = 360;
const css = `
  * { box-sizing: border-box; }
  body { margin: 0; width: ${width}px; height: ${height}px; display: flex; align-items: center; justify-content: center;
    background: #fff3df; color: #202344; font-family: 'Arial', sans-serif; font-size: 78px; font-weight: 900; }
  .word { font-weight: 900; }
  .outside { margin-right: 46px; color: #a13724; }
  .box { width: 218px; height: 218px; border: 10px solid #202344; }
  .stack { display: grid; text-align: center; gap: 14px; line-height: 1; }
  .stack strong { color: #a13724; }
  .lined { border-block: 9px solid #202344; min-width: 570px; padding: 20px 0; color: #a13724; text-align: center; }
  .split { display: flex; align-items: center; gap: 115px; }
  .split span + span { color: #a13724; }
  .board { background: #e0b084; padding: 12px 44px; border: 5px solid #202344; font-size: 68px; }
  .weather { gap: 52px; place-items: center; }
  .cloud { width: 222px; height: 64px; border-radius: 38px; position: relative; background: #3b5085; }
  .cloud::before, .cloud::after { content: ''; position: absolute; bottom: 30px; border-radius: 50%; background: #3b5085; }
  .cloud::before { left: 42px; width: 94px; height: 90px; }
  .cloud::after { right: 36px; width: 78px; height: 70px; }
  .cloud i { position: absolute; width: 7px; height: 28px; top: 68px; background: #3b5085; transform: rotate(22deg); }
  .cloud i:nth-child(1) { left: 65px; } .cloud i:nth-child(2) { left: 110px; } .cloud i:nth-child(3) { left: 155px; }
  .fish { position: relative; width: 155px; height: 90px; margin: 0 60px 0 55px; background: #cd5b3e; border: 6px solid #202344; border-radius: 55% 63% 57% 48%; }
  .fish::before { content: ''; position: absolute; left: -57px; top: 8px; width: 54px; height: 57px; background: #202344; clip-path: polygon(0 0, 100% 50%, 0 100%); }
  .fish i { position: absolute; right: 23px; top: 22px; width: 14px; height: 14px; border-radius: 50%; background: #202344; }
  .bowl { position: relative; width: 218px; height: 175px; border: 8px solid #202344; border-radius: 28px 28px 48% 48%; overflow: hidden; }
  .bowl i { position: absolute; inset: 48% 0 0; border-top: 5px solid #4166a5; background: #9dc7f3; }
  .tiles { display: flex; gap: 30px; margin-top: -65px; }
  .tiles b { display: grid; place-items: center; width: 135px; height: 135px; border: 8px solid #202344; }
  .tiles b:first-child { background: #ffd49b; }
  .return { position: absolute; top: 234px; font-size: 91px; color: #a13724; transform: scaleX(4); }
  .clock { position: relative; width: 190px; height: 190px; border-radius: 50%; background: #ffe5b9; border: 11px solid #202344; }
  .clock::after { content: ''; position: absolute; inset: 13px; border: 4px dotted #a13724; border-radius: 50%; }
  .clock i, .clock b { position: absolute; left: 50%; top: 50%; border-radius: 8px; width: 8px; height: 58px; background: #202344; transform-origin: center top; transform: rotate(175deg); }
  .clock b { height: 48px; transform: rotate(-67deg); }
  .wing { position: relative; width: 155px; height: 84px; margin-top: -48px; background: #fffafa; border: 7px solid #202344; border-radius: 10% 90% 15% 90%; transform: rotate(14deg); z-index: -1; }
  .wing.left { margin-right: -14px; } .wing.right { margin-left: -14px; transform: scaleX(-1) rotate(14deg); }
  .thoughts { display: flex; align-items: end; gap: 48px; font-size: 60px; }
  .thoughts div { position: relative; }
  .thoughts small { position: absolute; inset: auto 0 109%; color: #a13724; text-align: center; font-size: 46px; }
  .alphabet { display: flex; align-items: center; gap: 28px; font-size: 68px; }
  .alphabet b { width: 73px; height: 84px; border: 6px dashed #a13724; border-radius: 7px; }
  .moon { position: relative; display: grid; place-items: center; width: 280px; height: 280px; border-radius: 50%; background: #2856a1; color: white; }
  .moon i { position: absolute; top: 37px; left: 65px; width: 32px; height: 32px; border-radius: 50%; background: #5280c1; box-shadow: 124px 15px #5280c1, 29px 169px #5280c1, 113px 126px #5280c1; }
  .moon b { position: relative; }
  .thickness strong { -webkit-text-stroke: 5px #a13724; letter-spacing: .08em; }
  .thickness span { color: transparent; -webkit-text-stroke: 2px #2856a1; letter-spacing: .08em; }
  .stairs { display: flex; align-items: flex-start; gap: 43px; margin-top: -20px; }
  .stairs span:nth-child(2) { margin-top: 54px; } .stairs span:nth-child(3) { margin-top: 108px; } .stairs span:nth-child(4) { margin-top: 162px; color: #a13724; }
  .wall { display: grid; place-items: center; background-color: #db9274; border: 6px solid #202344; width: 586px; height: 229px;
    background-image: linear-gradient(0deg,#fff3df 5px,transparent 5px), linear-gradient(90deg,#fff3df 5px,transparent 5px); background-size: 85px 44px; }
  .wall span { background: #fff3df; padding: 4px 19px; transform: rotate(-7deg); }
  .small-talk { font-size: 39px; letter-spacing: .03em; color: #a13724; }
  .feet { display: flex; gap: 54px; margin-top: 24px; }
  .foot { display: grid; place-items: center; position: relative; width: 89px; height: 161px; border-radius: 45% 49% 40% 40%; background: #3b5085; color: white; font-size: 58px; transform: rotate(-14deg); }
  .foot::after { content: ''; position: absolute; width: 28px; height: 32px; left: -3px; top: -36px; border-radius: 50%; background: #3b5085; box-shadow: 26px 0 #3b5085, 46px 9px 0 -3px #3b5085, 61px 21px 0 -6px #3b5085, 71px 33px 0 -8px #3b5085; }
  .jar { display: grid; place-items: center; width: 210px; height: 166px; margin-right: 95px; border: 8px solid #202344; border-right-style: dashed; border-radius: 45px 12px 12px 45px; background: #ffc989; transform: rotate(30deg); font-size: 40px; }
  .beans { display: flex; width: 165px; flex-wrap: wrap; gap: 15px; margin: 67px 0 0 -50px; }
  .beans i { width: 31px; height: 21px; background: #a13724; border-radius: 48% 62% 50% 38%; transform: rotate(20deg); }
  .beans i:nth-child(even) { transform: translateY(25px) rotate(130deg); }
  .bucket { display: grid; place-items: center; width: 198px; height: 164px; margin-top: 38px; position: relative; border: 9px solid #202344; border-radius: 8px 8px 36px 36px; background: #dbe8fc; }
  .bucket::before { content: ''; position: absolute; width: 139px; height: 74px; bottom: 100%; border: 8px solid #202344; border-bottom: 0; border-radius: 80px 80px 0 0; }
  .drop { width: 33px; height: 33px; border-radius: 0 50% 50%; transform: rotate(45deg); background: #2856a1; }
  .sock { display: flex; gap: 25px; align-items: center; font-size: 115px; }
  .sock span { border: 6px solid #a13724; color: #a13724; padding: 13px 17px; font-size: 50px; }
  .mice { display: flex; gap: 50px; }
  .mouse { position: relative; width: 126px; height: 105px; margin-top: 15px; border: 6px solid #202344;
    border-radius: 48% 48% 51% 51%; background: #acabc1; }
  .mouse::before, .mouse::after { content: ''; position: absolute; width: 42px; height: 42px; top: -30px;
    border: 6px solid #202344; border-radius: 50%; background: #eab2ae; z-index: -1; }
  .mouse::before { left: 0; } .mouse::after { right: 0; }
  .mouse i { position: absolute; inset: 21px -4px auto; height: 27px; background: #202344; }
  .mouse i::after { content: ''; position: absolute; width: 13px; height: 11px; top: 39px; left: calc(50% - 6px);
    border-radius: 50%; background: #a13724; }
  .tunnel { position: relative; width: 624px; height: 294px; overflow: hidden; border-radius: 150px 150px 12px 12px;
    background: repeating-radial-gradient(ellipse at 63% 54%, #202344 0 34px, #505780 35px 39px, #202344 40px 61px); }
  .tunnel::after { content: ''; position: absolute; inset: 0; background: #2d3255;
    clip-path: polygon(61% 67%, 65% 67%, 100% 100%, 13% 100%); }
  .tunnel i { position: absolute; left: 63%; top: 54%; transform: translate(-50%, -50%); width: 70px; height: 84px;
    border-radius: 46% 46% 10% 10%; background: #fff5bb; box-shadow: 0 0 30px 13px #eab87999; }
  .lips { position: relative; display: grid; place-items: center; width: 440px; height: 230px; }
  .lips::before { content: ''; position: absolute; inset: 0; background: #a13724;
    clip-path: polygon(0 50%, 15% 34%, 35% 8%, 50% 20%, 65% 8%, 85% 34%, 100% 50%, 87% 68%, 69% 87%, 50% 94%, 31% 87%, 13% 68%); }
  .lips span { z-index: 1; width: 272px; border-radius: 50%; background: #fff3df; text-align: center; font-size: 66px; }
  .cloud-nine { place-items: center; gap: 46px; margin-top: -27px; }
  .cloud-nine .cloud { height: 86px; color: #fff; }
  .cloud-nine .cloud span { position: relative; z-index: 1; font-size: 69px; }
  .hammer { position: relative; width: 29px; height: 150px; margin: 52px 117px 0 19px; border: 5px solid #202344;
    border-radius: 7px; background: #d98955; transform: rotate(43deg); }
  .hammer::before { content: ''; position: absolute; left: -47px; top: -24px; width: 119px; height: 44px;
    border: 6px solid #202344; border-radius: 8px; background: #9ca2b7; }
  .ice { display: grid; place-items: center; width: 180px; height: 168px; border: 7px solid #2856a1;
    border-radius: 24px; background: #b6d9f3; transform: rotate(-8deg); }
  .ice i { width: 116px; height: 125px; background: #2856a1;
    clip-path: polygon(42% 0, 57% 32%, 40% 42%, 87% 62%, 62% 74%, 87% 100%, 52% 76%, 70% 63%, 28% 43%, 48% 29%); }
  .bill { display: grid; place-items: center; width: 230px; height: 135px; border: 8px double #205644;
    border-radius: 11px; background: #c1e0b3; color: #205644; font-family: Georgia, serif; }
  .talk-bubble { position: relative; margin: -92px 0 0 33px; width: 121px; height: 85px; border: 6px solid #202344;
    border-radius: 50%; background: #fff; text-align: center; font-size: 52px; line-height: 61px; }
  .talk-bubble::after { content: ''; position: absolute; bottom: -17px; left: 2px; width: 31px; height: 23px;
    background: #202344; clip-path: polygon(15% 0, 100% 0, 0 100%); }
  .room { position: relative; display: grid; place-items: end center; width: 610px; height: 270px; padding-bottom: 45px;
    border: 8px solid #202344; background: linear-gradient(#f8dbc0 0 78%, #d59569 78% 100%); }
  .room::before { content: ''; position: absolute; width: 86px; height: 69px; right: 42px; top: 34px; border: 6px solid #202344;
    background: linear-gradient(90deg, transparent 46%, #202344 46% 54%, transparent 54%), #d1e6f5; }
  .elephant { position: relative; width: 202px; height: 121px; border: 6px solid #202344;
    border-radius: 43% 34% 33% 27%; background: #8889ad; }
  .elephant::before { content: ''; position: absolute; left: -56px; top: 8px; width: 82px; height: 78px;
    border: 6px solid #202344; border-radius: 50%; background: #8889ad; }
  .elephant::after { content: ''; position: absolute; left: -57px; top: 44px; width: 47px; height: 77px;
    border: 6px solid #202344; border-top: 0; border-radius: 0 0 55% 60%; background: #8889ad; }
  .elephant i { position: absolute; left: -16px; top: 14px; z-index: 1; width: 53px; height: 63px;
    border: 5px solid #202344; border-radius: 50%; background: #ad9cbb; }
  .elephant b { position: absolute; left: -38px; top: 27px; z-index: 2; width: 9px; height: 9px;
    border-radius: 50%; background: #202344; }
  .elephant em { position: absolute; left: 34px; top: 86px; width: 29px; height: 58px;
    background: #202344; border-radius: 8px; box-shadow: 104px 0 #202344; }
  .court { display: flex; width: 592px; height: 253px; border: 8px solid #202344;
    background: linear-gradient(90deg,#567d68 49.5%,#fff 49.5% 50.5%,#759a77 50.5%); }
  .court div { position: relative; display: grid; place-items: end center; padding-bottom: 24px;
    width: 50%; margin-left: auto; border: 4px solid #fff; color: #fff; font-size: 51px; }
  .court i { position: absolute; top: 53px; left: 53%; width: 41px; height: 41px;
    border: 4px solid #202344; border-radius: 50%; background: #ffdf5a; }
  .haystack { position: relative; margin-top: 37px; width: 365px; height: 168px; border: 7px solid #a76b26;
    border-radius: 53% 53% 16% 16%; background: repeating-linear-gradient(39deg,#f0b955 0 9px,#ffd882 9px 14px,#dc982f 14px 18px); }
  .haystack i { position: absolute; left: 59%; top: -73px; width: 15px; height: 130px; border: 3px solid #202344;
    border-radius: 9px 9px 90% 90%; background: #dde7f2; transform: rotate(44deg); }
  .haystack i::before { content: ''; position: absolute; left: 2px; top: 4px; width: 5px; height: 14px;
    border-radius: 50%; background: #202344; }
  .penny { display: grid; place-items: center; width: 149px; height: 149px; margin-right: 54px; border: 8px double #82482c;
    border-radius: 50%; background: #db9064; color: #592c20; font-family: Georgia, serif; font-size: 64px; }
  .thought-bubble { position: relative; width: 289px; height: 128px; display: grid; place-items: center;
    border: 6px solid #202344; border-radius: 50%; background: #fff; font-size: 36px; }
  .thought-bubble::after { content: ''; position: absolute; left: 21px; bottom: -43px; width: 22px; height: 22px;
    border-radius: 50%; border: 5px solid #202344; background: #fff; box-shadow: -28px 20px 0 -5px #202344; }
`;

const monochromeCss = `
  body { height: ${reviewedCardHeight}px; color: #000; background: #fff; }
  .outside, .stack strong, .lined, .split span + span, .return, .stairs span:nth-child(4) { color: #000; }
  .box, .lined, .tiles b, .clock, .clock::after, .wing, .alphabet b, .bill,
  .talk-bubble, .room, .room::before, .elephant, .elephant::before, .elephant::after, .elephant i,
  .court, .court i, .haystack, .haystack i { border-color: #000; }
  .tiles b:first-child, .clock, .wing, .bill, .elephant, .elephant::before, .elephant::after, .elephant i,
  .court i, .haystack i { background: #fff; }
  .clock i, .clock b, .cloud, .cloud::before, .cloud::after, .lips::before,
  .talk-bubble::after, .elephant b, .elephant em, .haystack i::before { background: #000; }
  .thickness strong { -webkit-text-stroke-color: #000; }
  .thickness span { -webkit-text-stroke-color: #000; }
  .lips span { background: #fff; }
  .bill { color: #000; }
  .room { background: linear-gradient(#fff 0 77%, #000 77% 79%, #fff 79%); }
  .room::before { background: linear-gradient(90deg, #fff 46%, #000 46% 54%, #fff 54%); }
  .elephant em { box-shadow: 104px 0 #000; }
  .court { background: linear-gradient(90deg,#fff 49.5%,#000 49.5% 50.5%,#fff 50.5%); }
  .court div { color: #000; }
  .haystack { background: repeating-linear-gradient(39deg, #fff 0 13px, #000 13px 15px, #fff 15px 18px); }
`;

const assetDir = new URL('../public/assets/rebus/', import.meta.url);
await mkdir(assetDir, { recursive: true });
const browser = await chromium.launch({ channel: process.env.REBUS_BROWSER_CHANNEL || undefined });
const manifest = [];
const rows = [];
const sql = (value) => `'${value.replaceAll("'", "''")}'`;
const slugFor = (position) => `rebus-${String(position).padStart(2, '0')}`;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  for (const [index, [answer, difficulty, artwork, alt, hint, aliases, explanation]] of puzzles.entries()) {
    const position = index + 1;
    const assetId = slugFor(position);
    const fileName = `${assetId}.png`;
    const path = `/assets/rebus/${fileName}`;
    const imageFile = new URL(fileName, assetDir);
    if (artwork === null) {
      await access(imageFile);
    } else {
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}</style>${artwork}`);
      await writeFile(imageFile, await page.screenshot({ animations: 'disabled' }));
    }
    rows.push(`  (${[assetId, path, alt, answer, difficulty, hint, explanation].map(sql).join(', ')}, ${position}, array[${aliases.map(sql).join(', ')}]::text[])`);
  }

  await page.setViewportSize({ width, height: reviewedCardHeight });
  for (const position of defaultOrder) {
    const [, , artwork, alt] = puzzles[position - 1];
    const assetId = slugFor(position);
    const fileName = artwork === null ? `${assetId}.png` : `${assetId}-mono.png`;
    if (artwork !== null) {
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>${css}${monochromeCss}</style>${artwork}`);
      await writeFile(new URL(fileName, assetDir), await page.screenshot({ animations: 'disabled' }));
    }
    manifest.push({ assetId, path: `/assets/rebus/${fileName}`, alt: restyledDescriptions.get(position) ?? alt, width, height: reviewedCardHeight });
  }
} finally {
  await browser.close();
}

await writeFile(new URL('../src/data/rebus-manifest.json', import.meta.url), `${JSON.stringify(manifest, null, 2)}\n`);
const retireQuestions = `-- Keep existing question snapshots and hide these built-ins from new drafts.
update public.question_bank set status = 'draft'
where owner_id is null and industry = 'Rebus'
  and slug in (${retiredPositions.map((position) => sql(slugFor(position))).join(', ')});

`;
const questionMigrations = [
  ['20261101000400_rebus_questions.sql', rows.slice(0, 20), height, ''],
  ['20261101000700_rebus_extra_questions.sql', rows.slice(20, 30), height, ''],
  ['20261101000800_rebus_reviewed_pack.sql', rows.slice(30), reviewedCardHeight, retireQuestions],
];
for (const [fileName, batch, imageHeight, prefix] of questionMigrations) {
  await writeFile(new URL(`../supabase/migrations/${fileName}`, import.meta.url), `-- Generated by scripts/generate-rebus.mjs.
${prefix}insert into public.question_bank (
  slug, default_order, movie_title, industry, difficulty, meme_format,
  image_source, image_path, image_alt, image_width, image_height,
  clues, hint, accepted_answers, explanation
)
select slug, position, answer, 'Rebus', difficulty::public.difficulty, 'Visual rebus',
       'asset', image_path, alt, ${width}, ${imageHeight},
       jsonb_build_array(jsonb_build_object('text', alt)), hint, aliases, explanation
from (values
${batch.join(',\n')}
) as questions(slug, image_path, alt, answer, difficulty, hint, explanation, position, aliases)
on conflict (slug) do nothing;
`);
}

const orderedRows = manifest.map((card, index) => (
  `  (${[card.assetId, card.path, card.alt].map(sql).join(', ')}, ${index + 1})`
));
await writeFile(new URL('../supabase/migrations/20261101000900_rebus_shuffled_pack.sql', import.meta.url), `-- Generated by scripts/generate-rebus.mjs.
-- Only the built-in bank changes so existing question snapshots keep their assets.
update public.question_bank as q
set default_order = revised.position,
    image_path = revised.path,
    image_alt = revised.alt,
    image_width = ${width},
    image_height = ${reviewedCardHeight},
    clues = jsonb_build_array(jsonb_build_object('text', revised.alt))
from (values
${orderedRows.join(',\n')}
) as revised(slug, path, alt, position)
where q.slug = revised.slug and q.owner_id is null and q.industry = 'Rebus';

update public.question_bank
set movie_title = 'Think out of the box',
    accepted_answers = array_replace(accepted_answers, 'Think out of the box', 'Think outside the box')
where slug = 'rebus-01' and owner_id is null and industry = 'Rebus';
`);

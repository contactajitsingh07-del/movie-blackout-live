// Tambola helpers shared by server and client (no secrets here).

export type TambolaPrize = 'earlyFive' | 'topLine' | 'middleLine' | 'bottomLine' | 'corners' | 'fullHouse';

export const PRIZE_LABEL: Record<TambolaPrize, string> = {
  earlyFive: 'Early Five',
  topLine: 'Top Line',
  middleLine: 'Middle Line',
  bottomLine: 'Bottom Line',
  corners: 'Four Corners',
  fullHouse: 'Full House',
};

export const PRIZE_POINTS: Record<TambolaPrize, number> = {
  earlyFive: 50,
  topLine: 80,
  middleLine: 80,
  bottomLine: 80,
  corners: 60,
  fullHouse: 200,
};

/** A ticket: 3 rows × 9 columns; 0 = empty cell. */
export type Ticket = number[][];

export function ticketNumbers(t: Ticket): number[] {
  return t.flat().filter((n) => n > 0);
}

/** True if the prize pattern on this ticket is complete given the called numbers. */
export function prizeComplete(prize: TambolaPrize, ticket: Ticket, called: ReadonlySet<number>): boolean {
  const row = (r: number) => ticket[r]!.filter((n) => n > 0);
  switch (prize) {
    case 'earlyFive':
      return ticketNumbers(ticket).filter((n) => called.has(n)).length >= 5;
    case 'topLine':
      return row(0).every((n) => called.has(n));
    case 'middleLine':
      return row(1).every((n) => called.has(n));
    case 'bottomLine':
      return row(2).every((n) => called.has(n));
    case 'corners': {
      const top = row(0);
      const bottom = row(2);
      return [top[0]!, top.at(-1)!, bottom[0]!, bottom.at(-1)!].every((n) => called.has(n));
    }
    case 'fullHouse':
      return ticketNumbers(ticket).every((n) => called.has(n));
  }
}

/** Traditional calls for some numbers; others are just read out. */
export const CALLS: Record<number, string> = {
  1: 'Kelly’s eye', 2: 'One little duck', 3: 'Cup of tea', 4: 'Knock at the door', 5: 'Man alive',
  6: 'Half a dozen', 7: 'Lucky seven', 8: 'Garden gate', 9: 'Doctor’s orders', 11: 'Legs eleven',
  12: 'One dozen', 13: 'Unlucky for some', 14: 'Valentine’s Day', 15: 'Young and keen', 16: 'Sweet sixteen',
  17: 'Dancing queen', 18: 'Coming of age', 19: 'Goodbye teens', 20: 'One score', 21: 'Key of the door',
  22: 'Two little ducks', 23: 'Thee and me', 24: 'Two dozen', 25: 'Duck and dive', 26: 'Pick and mix',
  27: 'Gateway to heaven', 29: 'Rise and shine', 31: 'Get up and run', 32: 'Buckle my shoe', 33: 'All the threes',
  34: 'Ask for more', 35: 'Jump and jive', 36: 'Three dozen', 39: 'Thirty-nine steps', 40: 'Naughty forty',
  44: 'All the fours', 45: 'Halfway there', 48: 'Four dozen', 50: 'Half a century', 52: 'Deck of cards',
  55: 'All the fives', 60: 'Five dozen', 66: 'Clickety click', 69: 'Either way up', 72: 'Six dozen',
  76: 'Seventy-six trombones', 77: 'All the sevens', 84: 'Seven dozen', 88: 'All the eights', 89: 'Nearly there',
  90: 'Top of the shop',
};

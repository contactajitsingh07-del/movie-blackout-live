import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemeImage } from '@/components/game/meme-image';
import { CountdownRing } from '@/components/game/countdown';
import { BlackoutReveal } from '@/components/game/blackout-reveal';
import { QuestionStage } from '@/components/game/question-stage';
import { PreviewDialog } from '@/components/host/preview-dialog';
import { Leaderboard } from '@/components/game/leaderboard';
import { initials } from '@/components/game/badges';
import type { LeaderboardRow } from '@/lib/types';

const logClientEvent = vi.fn();
vi.mock('@/lib/api', () => ({ api: { logClientEvent: (...a: unknown[]) => logClientEvent(...a) } }));
vi.mock('@/lib/env', () => ({ env: { supabaseUrl: 'https://proj.supabase.co', supabaseKey: 'k', configured: true, publicOrigin: 'http://x' } }));

describe('MemeImage', () => {
  const image = { source: 'asset' as const, path: '/assets/memes/case-01.webp', alt: 'Two buttons', width: 692, height: 346 };

  it('reserves the aspect ratio and shows a skeleton while loading', () => {
    render(<MemeImage image={image} memeFormat="The Two-Button Meme" />);
    const fig = screen.getByTestId('meme-image');
    expect(fig).toHaveAttribute('data-status', 'loading');
    expect(fig.style.aspectRatio).toBe('692 / 346');
  });

  it('falls back to a labelled card with retry, and logs the failure', () => {
    render(<MemeImage image={image} memeFormat="The Two-Button Meme" gameId="g1" />);
    fireEvent.error(screen.getByAltText('Two buttons'));
    expect(screen.getByTestId('meme-image')).toHaveAttribute('data-status', 'error');
    expect(screen.getByText('The Two-Button Meme')).toBeInTheDocument();
    expect(logClientEvent).toHaveBeenCalledWith('g1', 'image_load_failed', expect.objectContaining({ path: image.path }));
    fireEvent.click(screen.getByRole('button', { name: /retry image/i }));
    expect(screen.getByAltText('Two buttons')).toHaveAttribute('src', '/assets/memes/case-01.webp?retry=1');
  });

  it('shows the label card for clue-only questions', () => {
    render(<MemeImage image={{ source: 'none', path: null, alt: null, width: null, height: null }} memeFormat="Galaxy Brain" />);
    expect(screen.getByText('This case is clue-only.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });
});

describe('QuestionStage', () => {
  it('shows a rebus image with a text fallback and the shared hint and answer controls', () => {
    const alt = 'THINK sits to the left of an empty square.';
    render(<QuestionStage total={20} hint="Where is the word?" question={{
      position: 1,
      industry: 'Rebus',
      difficulty: 'Easy',
      meme_format: 'Visual rebus',
      teaser: null,
      image: { source: 'asset', path: '/assets/rebus/rebus-01.png', alt, width: 840, height: 420 },
      clues: [{ text: alt }],
      emoji_clue: null,
      has_hint: true,
      points: 100,
      explanation_bonus_points: 20,
    }}><button>Send answer</button></QuestionStage>);
    const image = screen.getByRole('img', { name: alt });
    expect(image).toHaveAttribute('src', '/assets/rebus/rebus-01.png');
    expect(screen.getByRole('note')).toHaveTextContent('Where is the word?');
    expect(screen.getByRole('button', { name: 'Send answer' })).toBeInTheDocument();
    fireEvent.error(image);
    expect(screen.getByTestId('meme-image').querySelector('p')).toHaveTextContent(alt);
  });
});

describe('Player preview', () => {
  it.each([
    ['Rebus', 'Type the word or phrase'],
    ['Hollywood', 'Type the movie title'],
  ] as const)('uses the correct answer prompt for %s questions', (industry, placeholder) => {
    render(<PreviewDialog open onOpenChange={() => {}} startIndex={0} defaultTimer={45} hintsEnabled questions={[{
      id: 'q1', movie_title: 'Example', industry, difficulty: 'Easy', meme_format: 'Example clue', teaser: null,
      image_source: 'none', image_path: null, image_alt: null, image_width: null, image_height: null,
      clues: [{ text: 'THINK is written next to an empty square.' }], emoji_clue: null, hint: null,
      accepted_answers: [], explanation: null, base_points: 100, time_limit_seconds: null,
      explanation_bonus_points: 20, attribution: null,
    }]} />);
    expect(screen.getByRole('textbox', { name: 'Answer (preview only)' })).toHaveAttribute('placeholder', placeholder);
  });
});

describe('CountdownRing', () => {
  it('exposes the time left accessibly and warns in the last 10 seconds', () => {
    const { rerender } = render(<CountdownRing remainingMs={30_000} durationMs={45_000} status="open" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('30 seconds left');
    rerender(<CountdownRing remainingMs={9_100} durationMs={45_000} status="open" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('10 seconds left');
    expect(screen.getByText('10')).toHaveClass('text-wrong');
    rerender(<CountdownRing remainingMs={20_000} durationMs={45_000} status="paused" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('Paused with 20 seconds left');
    rerender(<CountdownRing remainingMs={0} durationMs={45_000} status="closed" />);
    expect(screen.getByRole('timer')).toHaveAccessibleName('Time is up');
  });
});

describe('BlackoutReveal', () => {
  it('contains no answer before the reveal', () => {
    const { container } = render(<BlackoutReveal title={null} />);
    expect(container.textContent).not.toMatch(/Matrix/);
    expect(screen.getByText('Answer hidden until time is up')).toBeInTheDocument();
  });
  it('shows the title, verdict and explanation after the reveal', () => {
    render(<BlackoutReveal title="The Matrix" explanation="Red pill." verdict={{ is_correct: true, points: 60, answered: true }} />);
    expect(screen.getByText('The Matrix')).toBeInTheDocument();
    expect(screen.getByTestId('verdict')).toHaveTextContent('You got it. +60 points');
  });
});

describe('Leaderboard', () => {
  const row = (id: string, name: string, total: number, rank: number): LeaderboardRow => ({
    participant_id: id, display_name: name, total, correct: total / 100, answered: 1, scored_rounds: 1, accuracy: total ? 100 : 0,
    avg_correct_ms: 4000, cum_correct_ms: 4000, current_streak: 0, best_streak: 0, bonus: 0, hints_used: 0, rank,
  });
  it('marks the current player, the leader and whether it is final', () => {
    const rows = [row('a', 'Asha', 200, 1), row('b', 'Bharat', 100, 2), row('c', 'Chen', 0, 3)];
    const { rerender } = render(<Leaderboard rows={rows} meId="b" final={false} />);
    expect(screen.getByText('Provisional')).toBeInTheDocument();
    expect(screen.getAllByTestId('leaderboard-row')[1]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByLabelText('Rank 1')).toBeInTheDocument();
    rerender(<Leaderboard rows={rows} meId="c" final limit={2} />);
    expect(screen.getByText('Final')).toBeInTheDocument();
    // Current player outside the limit is still shown.
    expect(screen.getAllByTestId('leaderboard-row')).toHaveLength(3);
  });
});

describe('initials', () => {
  it.each([
    ['Asha Kumar', 'AK'],
    ['Player 07', 'P7'],
    ['Player 12', 'P12'],
    ['Zed', 'ZE'],
  ])('%s → %s', (n, i) => expect(initials(n)).toBe(i));
});

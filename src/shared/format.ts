import type { RoundKind } from './types';

export function formatPercent(value: number, digits = 1): string {
  const clamped = Math.max(0, Math.min(100, value));
  return `${clamped.toFixed(digits)}%`;
}

export function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function roundTitle(kind: RoundKind): string {
  switch (kind) {
    case 'ham_sandwich':
      return 'The Ham-Sandwich Cut';
    case 'pillar_split':
      return 'The Pillar Cut';
    case 'unequal_heirs':
      return 'The Unequal Heirs';
    case 'master_portion':
      return 'The Master Portion';
    case 'reddit_split':
      return 'The Reddit Split';
  }
}

/** One short, iconographic line per round (never a paragraph). */
export function roundRule(kind: RoundKind): string {
  switch (kind) {
    case 'ham_sandwich':
      return 'Equal halves, equal toppings';
    case 'pillar_split':
      return 'Three equal rooms, avoid the pillars';
    case 'unequal_heirs':
      return 'Exact shares, matching treasures';
    case 'master_portion':
      return 'Four equal portions, one garnish each';
    case 'reddit_split':
      return 'Cut into two equally desirable halves';
  }
}

function scoreBlock(score: number): string {
  if (score >= 95) return '🟩';
  if (score >= 85) return '🟨';
  return '🟥';
}

export type ShareCardInput = {
  dayNumber: number;
  themeName: string;
  roundScores: number[];
  composite: number;
  medalTitle: string;
  medalIcon: string;
  streak: number;
  username?: string;
  crowdScore?: number;
};

/** Spoiler-free comment card: no cut angles, no solutions. */
export function buildShareCard(input: ShareCardInput): string {
  const rounds = input.roundScores
    .map((score, i) => {
      if (i === 4 && input.crowdScore !== undefined) {
        return `R5 🤝 ${formatPercent(input.crowdScore)} with Reddit`;
      }
      return `R${i + 1} ${scoreBlock(score)} ${formatPercent(score)}`;
    })
    .join(' | ');
  const lines = [
    `Fair Share #${input.dayNumber} — ${input.themeName} · ${formatPercent(input.composite)} ${input.medalIcon} (${input.medalTitle})`,
    rounds,
    `🔥 ${input.streak}-day streak${input.username ? ` · Submitted by u/${input.username}` : ''}`,
  ];
  return lines.join('\n');
}

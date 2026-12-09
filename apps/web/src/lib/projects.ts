import type { ProjectBoardView } from '@industryfour/core';

/** A piece of a room message: plain text, or `@Name` of a participant (Task_16). */
export interface MentionPart {
  text: string;
  mention: boolean;
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits a message at the `@Name` of participants (longest name first, as the server reads it). */
export function mentionParts(body: string, names: readonly string[]): MentionPart[] {
  const sorted = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length);
  if (sorted.length === 0) return [{ text: body, mention: false }];
  const pattern = new RegExp(`@(?:${sorted.map(escape).join('|')})`, 'g');
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of body.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: body.slice(last, match.index), mention: false });
    parts.push({ text: match[0], mention: true });
    last = match.index + match[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false });
  return parts;
}

export function boardCount(board: ProjectBoardView): number {
  return Object.values(board.columns).reduce((sum, cards) => sum + cards.length, 0);
}

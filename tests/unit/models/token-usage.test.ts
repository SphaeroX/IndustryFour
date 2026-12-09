import { describe, expect, it } from 'vitest';
import { addTokenUsage, NO_TOKEN_USAGE } from '@industryfour/core';

// Task_10 (repairs a Task_09 weakness): token counts are summed over every
// attempt of a call; failed attempts cost money as well.

describe('token usage: sum over attempts', () => {
  it('adds input and output tokens', () => {
    expect(
      addTokenUsage({ inputTokens: 100, outputTokens: 0 }, { inputTokens: 120, outputTokens: 9 }),
    ).toEqual({ inputTokens: 220, outputTokens: 9 });
  });

  it('keeps a count unknown only while no attempt reported it', () => {
    expect(addTokenUsage(NO_TOKEN_USAGE, NO_TOKEN_USAGE)).toEqual(NO_TOKEN_USAGE);
    expect(addTokenUsage(NO_TOKEN_USAGE, { inputTokens: 50, outputTokens: null })).toEqual({
      inputTokens: 50,
      outputTokens: null,
    });
    expect(
      addTokenUsage(
        { inputTokens: 50, outputTokens: null },
        { inputTokens: null, outputTokens: 3 },
      ),
    ).toEqual({ inputTokens: 50, outputTokens: 3 });
  });
});

import { describe, expect, it } from 'vitest';
import {
  addMicros,
  centsToMicros,
  costOfCall,
  DEFAULT_MODEL_PRICES,
  formatMicros,
  parseMicrosPerMTok,
  periodOf,
  reservationBound,
  RESERVATION_INPUT_ALLOWANCE,
  type ModelPriceRates,
} from '../../../packages/core/src/index.ts';
import {
  COST_EXAMPLES,
  DISPLAY_EXAMPLES,
  PERIOD_EXAMPLES,
  SUM_OF_ROUNDED_CALLS,
} from '../../fixtures/costs/cost-examples.ts';

function rates(p: (typeof COST_EXAMPLES)[number]['dollarsPerMTok']): ModelPriceRates {
  return {
    inputMicrosPerMTok: parseMicrosPerMTok(p.input)!,
    outputMicrosPerMTok: parseMicrosPerMTok(p.output)!,
    cacheWrite5mMicrosPerMTok: parseMicrosPerMTok(p.write5m ?? '0')!,
    cacheWrite1hMicrosPerMTok: parseMicrosPerMTok(p.write1h ?? '0')!,
    cacheReadMicrosPerMTok: parseMicrosPerMTok(p.read ?? '0')!,
  };
}

describe('prices as integers', () => {
  it('reads published dollar prices per million tokens as micros without floats', () => {
    expect(parseMicrosPerMTok('4')).toBe(4_000_000);
    expect(parseMicrosPerMTok('0.10')).toBe(100_000);
    expect(parseMicrosPerMTok('6.25')).toBe(6_250_000);
    expect(parseMicrosPerMTok('0.000001')).toBe(1);
    expect(parseMicrosPerMTok('0,20')).toBe(200_000);
  });

  it('refuses prices that are negative, too precise or not a number', () => {
    for (const bad of ['-1', '0.0000001', 'abc', '', '1e3', '1.2.3']) {
      expect(parseMicrosPerMTok(bad), bad).toBeNull();
    }
  });

  it('turns cent into micros', () => {
    expect(centsToMicros(12_000)).toBe(120_000_000);
  });
});

describe('cost of a call (hand-computed oracles)', () => {
  for (const example of COST_EXAMPLES) {
    it(`example ${example.id}: ${example.label}`, () => {
      const cost = costOfCall(rates(example.dollarsPerMTok), {
        inputTokens: example.tokens.input,
        outputTokens: example.tokens.output,
        cacheWrite5mTokens: example.tokens.write5m ?? 0,
        cacheWrite1hTokens: example.tokens.write1h ?? 0,
        cacheReadTokens: example.tokens.read ?? 0,
      });
      expect(cost).toBe(example.expectedMicros);
      expect(Number.isSafeInteger(cost)).toBe(true);
    });
  }

  it('example 7: a million rounded calls sum exactly (rounding error at most one micro per call)', () => {
    const one = costOfCall(rates({ input: '0.10', output: '0.50' }), {
      inputTokens: 7,
      outputTokens: 0,
    });
    expect(one).toBe(SUM_OF_ROUNDED_CALLS.eachMicros);
    let total = 0;
    for (let i = 0; i < SUM_OF_ROUNDED_CALLS.calls; i += 1) total = addMicros(total, one);
    expect(total).toBe(SUM_OF_ROUNDED_CALLS.totalMicros);
    // Exact would be 700,000; the difference stays below one micro per call.
    expect(total - 700_000).toBeLessThan(SUM_OF_ROUNDED_CALLS.calls);
  });

  it('computes exactly where floating point would drift', () => {
    // 0.1 + 0.2 style: 10,000 calls of 0.0004 $ in floats is not 4 $.
    let float = 0;
    for (let i = 0; i < 10_000; i += 1) float += 0.0004;
    expect(float).not.toBe(4);
    const each = costOfCall(rates({ input: '4', output: '0' }), {
      inputTokens: 100,
      outputTokens: 0,
    });
    expect(each).toBe(400);
    let micros = 0;
    for (let i = 0; i < 10_000; i += 1) micros = addMicros(micros, each);
    expect(micros).toBe(4_000_000);
  });

  it('stays exact for products beyond the safe integer range', () => {
    // 2,000,000 tokens at 5,000 $/MTok: the numerator is 10^16, above 2^53.
    const cost = costOfCall(rates({ input: '5000', output: '0' }), {
      inputTokens: 2_000_001,
      outputTokens: 0,
    });
    expect(cost).toBe(10_000_005_000);
  });

  it('refuses token counts that are negative or not whole', () => {
    const r = rates({ input: '1', output: '1' });
    expect(() => costOfCall(r, { inputTokens: -1, outputTokens: 0 })).toThrow();
    expect(() => costOfCall(r, { inputTokens: 1.5, outputTokens: 0 })).toThrow();
  });
});

describe('display', () => {
  for (const example of DISPLAY_EXAMPLES) {
    it(`${example.micros} µ with ${example.decimals} decimals`, () => {
      expect(formatMicros(example.micros, 'USD', 'de', example.decimals)).toBe(example.de);
      expect(formatMicros(example.micros, 'USD', 'en', example.decimals)).toBe(example.en);
    });
  }

  it('uses the euro sign for EUR', () => {
    expect(formatMicros(12_500_000, 'EUR', 'de')).toBe('12,50 €');
  });
});

describe('period of the company clock', () => {
  for (const example of PERIOD_EXAMPLES) {
    it(`${example.at} in ${example.timeZone} is ${example.period}`, () => {
      expect(periodOf(new Date(example.at), example.timeZone)).toBe(example.period);
    });
  }
});

describe('reservation bound', () => {
  it('reserves bytes plus allowance as input and the output limit, per attempt', () => {
    const r = rates({ input: '4', output: '20' });
    const bytes = 1234;
    const bound = reservationBound(r, { inputBytes: bytes, maxOutputTokens: 100, maxAttempts: 3 });
    expect(RESERVATION_INPUT_ALLOWANCE).toBe(2000);
    expect(bound).toBe(3 * (4 * (bytes + 2000) + 2000));
  });

  it('counts a multi-byte character as several bytes', () => {
    const r = rates({ input: '1', output: '0' });
    const ascii = reservationBound(r, { text: 'aaaa', maxOutputTokens: 0, maxAttempts: 1 });
    const umlauts = reservationBound(r, { text: 'üüüü', maxOutputTokens: 0, maxAttempts: 1 });
    expect(umlauts - ascii).toBe(4);
  });
});

describe('shipped default prices', () => {
  it('are data with a check date and a note for the user, and include the free test model', () => {
    expect(DEFAULT_MODEL_PRICES.length).toBeGreaterThan(5);
    for (const price of DEFAULT_MODEL_PRICES) {
      // Task_31 (approved by the user, 19.12.2026): DeepSeek was checked later.
      expect(price.checkedOn).toBe(price.connector === 'deepseek' ? '2026-12-19' : '2026-12-09');
      expect(price.note).toContain('vom Nutzer zu prüfen');
      expect(price.currency).toBe('USD');
    }
    const opus = DEFAULT_MODEL_PRICES.find((p) => p.model === 'claude-opus-5-5')!;
    expect(opus.connector).toBe('claude');
    expect(opus.inputMicrosPerMTok).toBe(4_000_000);
    expect(opus.outputMicrosPerMTok).toBe(20_000_000);
    const test = DEFAULT_MODEL_PRICES.find((p) => p.connector === 'test')!;
    expect(test.inputMicrosPerMTok + test.outputMicrosPerMTok).toBe(0);
    expect(DEFAULT_MODEL_PRICES.map((p) => p.connector as string)).not.toContain('local');
  });
});

// Task_31: DeepSeek at its peak price (the cautious value; off-peak is half).
describe('shipped default prices of DeepSeek', () => {
  it('cover the flash and the pro model at the peak price', () => {
    const flash = DEFAULT_MODEL_PRICES.find((p) => p.model === 'deepseek-flash')!;
    expect(flash.connector).toBe('deepseek');
    expect(flash.inputMicrosPerMTok).toBe(300_000);
    expect(flash.outputMicrosPerMTok).toBe(1_200_000);
    expect(flash.cacheReadMicrosPerMTok).toBe(6_000);
    const pro = DEFAULT_MODEL_PRICES.find((p) => p.model === 'deepseek-v4-pro')!;
    expect(pro.connector).toBe('deepseek');
    expect(pro.inputMicrosPerMTok).toBe(1_320_000);
    expect(pro.outputMicrosPerMTok).toBe(3_960_000);
    expect(pro.note).toContain('Spitzenzeit');
  });
});

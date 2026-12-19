import { describe, expect, it } from 'vitest';
import { connectorsFromEnv } from '../../../apps/server/src/models/connectors/connector-config.ts';

// Task_09: keys and addresses come only from the environment; without them the
// application starts anyway and reports the cloud and local model as not set up.
describe('connectors from the environment', () => {
  it('starts without any key or address', () => {
    const connectors = connectorsFromEnv({});
    expect(connectors.claude.status()).toEqual({ available: false, reason: 'missing_key' });
    expect(connectors.local.status()).toEqual({ available: false, reason: 'missing_url' });
    expect(connectors.test.status()).toEqual({ available: true });
  });

  it('treats empty values as missing (as in .env.example)', () => {
    const connectors = connectorsFromEnv({
      ANTHROPIC_API_KEY: '',
      CLAUDE_API_URL: '',
      LOCAL_MODEL_URL: '',
    });
    expect(connectors.claude.status().available).toBe(false);
    expect(connectors.local.status().available).toBe(false);
  });

  it('sets up Claude with a key and the local model with an address', () => {
    const connectors = connectorsFromEnv({
      ANTHROPIC_API_KEY: 'sk-placeholder',
      CLAUDE_API_URL: 'http://127.0.0.1:9',
      LOCAL_MODEL_URL: 'http://127.0.0.1:9/v1',
    });
    expect(connectors.claude.status()).toEqual({ available: true });
    expect(connectors.local.status()).toEqual({ available: true });
  });
});

// Task_31: DeepSeek needs a key and the address of its API, both from `.env`.
describe('DeepSeek from the environment', () => {
  it('is not set up without key or address', () => {
    expect(connectorsFromEnv({}).deepseek.status()).toEqual({
      available: false,
      reason: 'missing_key',
    });
    expect(
      connectorsFromEnv({
        DEEPSEEK_API_KEY: 'sk-placeholder',
        DEEPSEEK_API_URL: '',
      }).deepseek.status(),
    ).toEqual({ available: false, reason: 'missing_url' });
  });

  it('is set up with key and address', () => {
    const connectors = connectorsFromEnv({
      DEEPSEEK_API_KEY: 'sk-placeholder',
      DEEPSEEK_API_URL: 'http://127.0.0.1:9',
    });
    expect(connectors.deepseek.status()).toEqual({ available: true });
    expect(connectors.deepseek.kind).toBe('deepseek');
  });
});

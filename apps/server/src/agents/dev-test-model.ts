import type { FastifyInstance } from 'fastify';
import type { ModelConnector } from '../models/connector.ts';
import type { TestModel, TestModelStep } from '../models/test-model.ts';

/**
 * Development only (docs/testing.md, Task_12): lets a developer script the
 * answers of the test model through the browser, to watch an agent run without
 * a real model. Registered only when `devTestModelScript` is set, which
 * `main.ts` never does in production. It reaches no provider and costs nothing.
 */
export function registerDevTestModelRoute(app: FastifyInstance, test: ModelConnector): void {
  if (!('script' in test)) return;
  const model = test as TestModel;
  app.post(
    '/api/dev/test-model/script',
    { config: { access: 'authenticated' } },
    async (request, reply) => {
      const raw = (request.body as { steps?: unknown } | null)?.steps;
      if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) {
        return reply.code(422).send({ error: 'validation', fields: { steps: 'invalid_format' } });
      }
      const steps: TestModelStep[] = [];
      for (const item of raw) {
        const step = item as Record<string, unknown>;
        if (step.hang === true) steps.push({ hang: true });
        else if (typeof step.error === 'string') steps.push({ error: step.error as never });
        else {
          const calls = Array.isArray(step.toolCalls) ? step.toolCalls : [];
          steps.push({
            ...(typeof step.text === 'string' ? { text: step.text } : {}),
            toolCalls: calls.map((call: Record<string, unknown>) => ({
              name: String(call.name),
              input: (call.input ?? {}) as Record<string, unknown>,
            })),
          });
        }
      }
      model.script(...steps);
      return { scripted: steps.length };
    },
  );
  // The browser tests hold their script lock until every step they wrote is used.
  app.get('/api/dev/test-model/script', { config: { access: 'authenticated' } }, async () => ({
    remaining: model.remaining(),
  }));
}

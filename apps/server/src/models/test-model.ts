import type {
  AssistantPart,
  ConnectorStatus,
  ModelConnectorKind,
  ModelError,
  StopReason,
} from '@industryfour/core';
import type { ConnectorCall, ConnectorOutcome, ModelConnector } from './connector.ts';

/**
 * The test model (Task_09): a connector without a real model and without cost.
 * Every later task tests with it. It plays scripted answers in order (text, tool
 * calls, fixed token counts, chosen errors, hanging until aborted), keeps a log
 * of every input it received and answers with a fixed text when nothing is
 * scripted. Tests can put it into any slot (`kind: 'claude'`) to see what a
 * provider would have received.
 */
export type TestModelStep =
  | {
      text?: string;
      toolCalls?: { name: string; input?: Record<string, unknown>; id?: string }[];
      stopReason?: StopReason;
      /** Input and output tokens; default 10 and 5. */
      usage?: [number | null, number | null];
    }
  | {
      error: ModelError;
      retryAfterMs?: number;
      /** Tokens the failed attempt cost; none by default. */
      usage?: [number | null, number | null];
    }
  | { hang: true };

export interface TestModel extends ModelConnector {
  /** Every call in order: the input log. */
  readonly calls: ConnectorCall[];
  /** Adds answers to the end of the shared script, for calls of any company. */
  script(...steps: TestModelStep[]): void;
  /**
   * Adds answers to the script of one company: only its calls take them, before
   * the shared script (the e2e server shares one test model among all companies).
   */
  scriptFor(tenantId: string, ...steps: TestModelStep[]): void;
  /** All text the model received (instructions, messages, tool results, tools). */
  receivedText(): string;
  /**
   * Answers of the script not used yet (Task_16: a test shows that nobody woke);
   * with a company, those of its own script.
   */
  remaining(tenantId?: string): number;
  /**
   * Task_29: answers bound to the situation. When the script is empty the
   * responder sees the call; `undefined` leaves it to the fixed text.
   */
  respond(responder: TestModelResponder): void;
  /** Drops the answers not used yet and the responder. */
  reset(): void;
}

export type TestModelResponder = (
  call: Omit<ConnectorCall, 'signal'>,
) => TestModelStep | undefined | Promise<TestModelStep | undefined>;

export const TEST_MODEL_REPLY = 'Test model reply: no real model was called.';
const DEFAULT_USAGE: [number, number] = [10, 5];

export function createTestModel(
  options: { kind?: ModelConnectorKind; status?: ConnectorStatus } = {},
): TestModel {
  const calls: ConnectorCall[] = [];
  const steps: TestModelStep[] = [];
  const stepsOf = new Map<string, TestModelStep[]>();
  let toolCallCount = 0;
  let responder: TestModelResponder | null = null;

  async function complete(call: ConnectorCall): Promise<ConnectorOutcome> {
    calls.push(structuredClone({ ...call, signal: undefined }) as unknown as ConnectorCall);
    if (call.signal.aborted) return { ok: false, error: 'cancelled' };
    const logged = calls[calls.length - 1]!;
    const own = logged.tenantId === undefined ? undefined : stepsOf.get(logged.tenantId);
    const step = own?.shift() ??
      steps.shift() ??
      (responder ? await responder(logged) : undefined) ?? { text: TEST_MODEL_REPLY };
    if ('hang' in step) {
      await new Promise<void>((resolve) =>
        call.signal.addEventListener('abort', () => resolve(), { once: true }),
      );
      return { ok: false, error: 'cancelled' };
    }
    if ('error' in step) {
      return {
        ok: false,
        error: step.error,
        ...(step.retryAfterMs === undefined ? {} : { retryAfterMs: step.retryAfterMs }),
        ...(step.usage === undefined
          ? {}
          : { usage: { inputTokens: step.usage[0], outputTokens: step.usage[1] } }),
      };
    }
    const content: AssistantPart[] = [];
    if (step.text !== undefined) content.push({ type: 'text', text: step.text });
    for (const tool of step.toolCalls ?? []) {
      toolCallCount += 1;
      content.push({
        type: 'tool_call',
        id: tool.id ?? `test-call-${toolCallCount}`,
        name: tool.name,
        input: structuredClone(tool.input ?? {}) as never,
      });
    }
    const [inputTokens, outputTokens] = step.usage ?? DEFAULT_USAGE;
    return {
      ok: true,
      content,
      stopReason: step.stopReason ?? (step.toolCalls?.length ? 'tool_use' : 'end'),
      usage: { inputTokens, outputTokens },
    };
  }

  return {
    kind: options.kind ?? 'test',
    calls,
    status: () => options.status ?? { available: true },
    complete,
    script: (...next) => void steps.push(...next),
    scriptFor: (tenantId, ...next) => {
      const own = stepsOf.get(tenantId) ?? [];
      own.push(...next);
      stepsOf.set(tenantId, own);
    },
    receivedText: () =>
      calls.map((call) => JSON.stringify([call.system, call.messages, call.tools])).join('\n'),
    remaining: (tenantId) =>
      tenantId === undefined ? steps.length : (stepsOf.get(tenantId)?.length ?? 0),
    respond: (next) => void (responder = next),
    reset: () => {
      steps.splice(0);
      stepsOf.clear();
      responder = null;
    },
  };
}

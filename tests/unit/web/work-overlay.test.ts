import { describe, expect, it } from 'vitest';
import { WORK_TARGETS, workOfPath } from '../../../apps/web/src/lib/work-overlay.ts';

// Task_42: tasks, approvals, chat, inbox and the overview open over the canvas;
// their own navigation (a task, an approval, a chat partner) stays in the popup.

describe('work over the canvas', () => {
  it('the bar: overview, tasks, approvals, chat, inbox', () => {
    expect(WORK_TARGETS.map((target) => [target.code, target.path])).toEqual([
      ['overview', '/'],
      ['tasks', '/tasks'],
      ['approvals', '/approvals'],
      ['chat', '/chat'],
      ['mail', '/mail'],
    ]);
  });

  it('paths below a target stay in its popup; others leave it', () => {
    expect(workOfPath('/')).toBe('overview');
    expect(workOfPath('/tasks/4f1c2e9a-0000-4000-8000-000000000001')).toBe('tasks');
    expect(workOfPath('/approvals/abc')).toBe('approvals');
    expect(workOfPath('/chat/abc')).toBe('chat');
    expect(workOfPath('/mail')).toBe('mail');
    // Standing approvals are a setting of the company (Task_41), not work.
    expect(workOfPath('/approvals/standing')).toBeNull();
    expect(workOfPath('/audit-trail')).toBeNull();
    expect(workOfPath('/organization')).toBeNull();
    expect(workOfPath('/tasksmore')).toBeNull();
  });
});

/**
 * The counter of open tasks in the navigation (Task_07) reloads when the inbox
 * changes a task; the shell listens for this event of the window.
 */
export const TASKS_CHANGED_EVENT = 'i4-tasks-changed';

export function announceTasksChanged(): void {
  window.dispatchEvent(new Event(TASKS_CHANGED_EVENT));
}

import { createTaskInputSchema } from '@industryfour/core';
import { defineAction } from '../../actions/catalog.ts';
import { unitReference } from '../../permissions/permission-repository.ts';
import { projectLocation } from '../../projects/project-repository.ts';
import { insertTask } from './task-creation.ts';

/**
 * Action "Aufgabe anlegen": a task with title, goal and type at a place of the
 * company. The rule of the type orders the candidates once; the system then
 * assigns the task in the same step (follow-up `task.assign`).
 */
export const createTaskAction = defineAction({
  name: 'task.create',
  description:
    'Creates a task with a title, the company goal it serves and its type, at an org unit ' +
    '(or the company level), or on the board of a project (projectId instead of the goal). ' +
    'The system assigns it right away by the rule of its type (human first by default), or ' +
    'to the actor given as assignee.',
  input: createTaskInputSchema,
  permission: 'task.create',
  events: ['task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async locate(scope, input) {
    // Task_16: a task of a project needs the permission in the project (participants have it).
    if (input.projectId) return [projectLocation(input.projectId)];
    return [await unitReference(scope, input.orgUnitId)];
  },
  async handler(ctx, input) {
    return { taskId: await insertTask(ctx, input) };
  },
});

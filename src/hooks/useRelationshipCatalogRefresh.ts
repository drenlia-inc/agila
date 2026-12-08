import { useEffect, useRef } from 'react';
import websocketClient from '../services/websocketClient';

type CatalogTask = {
  id: string;
  title?: string;
  ticket?: string;
};

type RelationshipRow = {
  task_id?: string;
  to_task_id?: string;
  related_task_title?: string;
  related_task_ticket?: string;
  task_title?: string;
  task_ticket?: string;
};

type Options = {
  taskId: string | undefined;
  availableTasks: CatalogTask[];
  parentTask: CatalogTask | null;
  childTasks: CatalogTask[];
  relationships: RelationshipRow[];
  onRefresh: () => void;
};

function remember(
  map: Map<string, { title: string; ticket: string }>,
  id: string | undefined,
  title: string | undefined,
  ticket: string | undefined
) {
  if (!id || map.has(id)) return;
  map.set(id, { title: title || '', ticket: ticket || '' });
}

/**
 * The child/related pickers are a snapshot from when the panel opened.
 * Refresh that snapshot when another task is created, restored, deleted,
 * or renamed. Column moves keep the same title and ticket, so they do not
 * refetch.
 */
export function useRelationshipCatalogRefresh({
  taskId,
  availableTasks,
  parentTask,
  childTasks,
  relationships,
  onRefresh,
}: Options) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const catalogRef = useRef(new Map<string, { title: string; ticket: string }>());
  const catalog = new Map<string, { title: string; ticket: string }>();
  for (const task of availableTasks) remember(catalog, task.id, task.title, task.ticket);
  if (parentTask) remember(catalog, parentTask.id, parentTask.title, parentTask.ticket);
  for (const child of childTasks) remember(catalog, child.id, child.title, child.ticket);
  for (const rel of relationships) {
    const otherId = rel.task_id === taskId ? rel.to_task_id : rel.task_id;
    const title = rel.task_id === taskId ? rel.related_task_title : rel.task_title;
    const ticket = rel.task_id === taskId ? rel.related_task_ticket : rel.task_ticket;
    remember(catalog, otherId, title, ticket);
  }
  if (taskId) catalog.delete(taskId);
  catalogRef.current = catalog;

  useEffect(() => {
    if (!taskId) return;

    let timer: number | null = null;
    const schedule = () => {
      if (timer != null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        onRefreshRef.current();
      }, 200);
    };

    const otherTaskId = (data: { task?: { id?: string }; taskId?: string }) =>
      data?.task?.id || data?.taskId || '';

    const onCreatedOrRestored = (data: { task?: { id?: string } }) => {
      const id = otherTaskId(data);
      if (!id || id === taskId) return;
      schedule();
    };

    const onDeleted = (data: { taskId?: string }) => {
      const id = data?.taskId;
      if (!id || id === taskId) return;
      if (!catalogRef.current.has(id)) return;
      schedule();
    };

    const onUpdated = (data: { task?: { id?: string; title?: string; ticket?: string | null } }) => {
      const task = data?.task;
      if (!task?.id || task.id === taskId) return;
      const known = catalogRef.current.get(task.id);
      if (!known) return;
      const title = task.title ?? known.title;
      const ticket = task.ticket ?? known.ticket;
      if (title === known.title && (ticket || '') === (known.ticket || '')) return;
      schedule();
    };

    websocketClient.onTaskCreated(onCreatedOrRestored);
    websocketClient.onTaskRestored(onCreatedOrRestored);
    websocketClient.onTaskDeleted(onDeleted);
    websocketClient.onTaskUpdated(onUpdated);
    return () => {
      if (timer != null) window.clearTimeout(timer);
      websocketClient.offTaskCreated(onCreatedOrRestored);
      websocketClient.offTaskRestored(onCreatedOrRestored);
      websocketClient.offTaskDeleted(onDeleted);
      websocketClient.offTaskUpdated(onUpdated);
    };
  }, [taskId]);
}

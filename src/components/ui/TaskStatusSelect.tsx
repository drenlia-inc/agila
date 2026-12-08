import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBoardColumns } from '../../api';
import websocketClient from '../../services/websocketClient';
import { useColumnDisplayTitle } from '../../utils/columnDisplayTitle';
import EnumPicker, { type EnumOption } from './EnumPicker';

type BoardColumnOption = {
  id: string;
  title: string;
  boardId: string;
  position?: number;
};

/** Column row as sent by the columns API and column websocket events. */
type ColumnWire = {
  id?: string;
  title?: string;
  boardId?: string;
  boardid?: string;
  board_id?: string;
  position?: number;
};

type ColumnEvent = {
  boardId?: string;
  columnId?: string;
  column?: ColumnWire;
  columns?: ColumnWire[];
};

function mapColumn(row: ColumnWire | null | undefined, fallbackBoardId: string): BoardColumnOption | null {
  const id = row?.id;
  if (!id) return null;
  return {
    id,
    title: row.title || '',
    boardId: row.boardId || row.boardid || row.board_id || fallbackBoardId,
    position: row.position,
  };
}

function sortColumns(rows: BoardColumnOption[]): BoardColumnOption[] {
  return [...rows].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}

export default function TaskStatusSelect({
  boardId,
  columnId,
  statusTitle,
  disabled = false,
  onChange,
  labelClassName,
  className,
}: {
  boardId?: string | null;
  columnId?: string | null;
  statusTitle?: string | null;
  disabled?: boolean;
  onChange: (column: { id: string; title: string }) => void;
  labelClassName?: string;
  /** @deprecated Native select class — ignored; custom picker uses form chrome. */
  selectClassName?: string;
  className?: string;
}) {
  const { t } = useTranslation('tasks');
  const columnDisplayTitle = useColumnDisplayTitle();
  const [columns, setColumns] = useState<BoardColumnOption[]>([]);

  useEffect(() => {
    if (!boardId) {
      setColumns([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      void getBoardColumns(boardId)
        .then((rows) => {
          if (cancelled) return;
          const next = (rows || [])
            .map((row) => mapColumn(row, boardId))
            .filter((row): row is BoardColumnOption => row != null);
          setColumns(sortColumns(next));
        })
        .catch(() => {
          if (!cancelled) setColumns([]);
        });
    };
    load();

    const sameBoard = (data: ColumnEvent | undefined) => data?.boardId === boardId;
    const replaceFromList = (rows: ColumnWire[]) => {
      const next = rows
        .map((row) => mapColumn(row, boardId))
        .filter((row): row is BoardColumnOption => row != null);
      setColumns(sortColumns(next));
    };

    const onCreated = (data: ColumnEvent) => {
      if (!sameBoard(data)) return;
      if (Array.isArray(data.columns) && data.columns.length > 0) {
        replaceFromList(data.columns);
        return;
      }
      load();
    };
    const onUpdated = (data: ColumnEvent) => {
      if (!sameBoard(data) || !data.column?.id) return;
      const mapped = mapColumn(data.column, boardId);
      if (!mapped) return;
      setColumns((prev) => {
        const idx = prev.findIndex((column) => column.id === mapped.id);
        if (idx === -1) return sortColumns([...prev, mapped]);
        const next = [...prev];
        next[idx] = { ...next[idx], ...mapped };
        return sortColumns(next);
      });
    };
    const onDeleted = (data: ColumnEvent) => {
      if (!sameBoard(data) || !data.columnId) return;
      setColumns((prev) => prev.filter((column) => column.id !== data.columnId));
    };
    const onReordered = (data: ColumnEvent) => {
      if (!sameBoard(data)) return;
      if (Array.isArray(data.columns) && data.columns.length > 0) {
        replaceFromList(data.columns);
        return;
      }
      load();
    };

    websocketClient.onColumnCreated(onCreated);
    websocketClient.onColumnUpdated(onUpdated);
    websocketClient.onColumnDeleted(onDeleted);
    websocketClient.onColumnReordered(onReordered);
    return () => {
      cancelled = true;
      websocketClient.offColumnCreated(onCreated);
      websocketClient.offColumnUpdated(onUpdated);
      websocketClient.offColumnDeleted(onDeleted);
      websocketClient.offColumnReordered(onReordered);
    };
  }, [boardId]);

  const optionsList = useMemo(() => {
    if (!columnId || columns.some((column) => column.id === columnId)) {
      return columns;
    }
    return [
      {
        id: columnId,
        title: statusTitle || '',
        boardId: boardId || '',
      },
      ...columns,
    ];
  }, [boardId, columnId, columns, statusTitle]);

  const options: EnumOption[] = useMemo(
    () =>
      optionsList.length === 0
        ? [{ value: '', label: t('gantt.noColumnsAvailable', { ns: 'common' }) }]
        : optionsList.map((column) => ({
            value: column.id,
            label: columnDisplayTitle(column),
          })),
    [optionsList, columnDisplayTitle, t]
  );

  const pickerDisabled = disabled || optionsList.length === 0;

  return (
    <EnumPicker
      className={className}
      label={t('labels.status')}
      labelClassName={labelClassName}
      options={options}
      value={columnId || ''}
      disabled={pickerDisabled}
      surface="panel"
      aria-label={t('labels.status')}
      onChange={(nextId) => {
        const next = optionsList.find((column) => column.id === nextId);
        if (!next || next.id === columnId) return;
        onChange({ id: next.id, title: next.title });
      }}
    />
  );
}

import { createStore, useStore } from '../live';
import { problem, SETTINGS, type SettingKey, type Values } from '../settings';
import type { UploadKind } from '../profile';
import type { EditPatch, EditResult, EditTarget } from './contract';
import { pendingEdits, useSetting } from './EditProvider';

export type Change =
  | { label: string; patch: EditPatch; inverse: EditPatch; moves?: [string, string] }
  | { label: string; target: EditTarget; restore: number; previous: number };

type Origin = 'edit' | 'undo' | 'redo';

interface Queued {
  id: number;
  change: Change;
  origin: Origin;
}

export interface Session {
  csrf: string;
  revalidate: () => Promise<void>;
  navigate: (path: string) => Promise<void> | void;
}

export type SaveStatus =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; label: string; origin: Origin }
  | { state: 'refused'; reason: string };

const HOLD_MS = 1000;

const status = createStore<SaveStatus>({ state: 'idle' });
const stacks = createStore<{ undo: Change[]; redo: Change[] }>({ undo: [], redo: [] });
const queue: Queued[] = [];
let refusal: string | null = null;
let nextId = 1;
let session: Session | undefined;

export function open(next: Session) {
  session = next;
}

export const beforeChange = new Set<() => void>();

export function targetOf(target: EditTarget) {
  return JSON.stringify(target);
}

function request({ change, origin }: Pick<Queued, 'change' | 'origin'>) {
  const back = origin === 'undo';
  return 'patch' in change
    ? { path: '/edit', field: 'patch', value: JSON.stringify(back ? change.inverse : change.patch) }
    : {
        path: '/edit/restore',
        field: 'version',
        value: String(back ? change.previous : change.restore),
      };
}

function shown({ change, origin }: Pick<Queued, 'change' | 'origin'>) {
  return 'patch' in change ? [origin === 'undo' ? change.inverse : change.patch] : [];
}

function slot(change: Change) {
  return (
    'patch' in change &&
    JSON.stringify([
      change.patch.target,
      'fields' in change.patch && Object.keys(change.patch.fields ?? {}).sort(),
      'blocks' in change.patch && change.patch.blocks !== undefined,
    ])
  );
}

async function answer(response: Response): Promise<EditResult | { upload: string }> {
  if (response.headers.get('content-type')?.includes('json')) {
    return (await response.json()) as EditResult | { upload: string };
  }
  return {
    ok: false,
    error:
      response.status === 403 || response.status === 404
        ? 'This is no longer yours to change. Reload the page and sign in again.'
        : `The server answered ${response.status}, so nothing was saved.`,
  };
}

async function post(path: string, fields: Record<string, string | Blob>) {
  const body = new FormData();
  body.set('csrf', session!.csrf);
  for (const [name, value] of Object.entries(fields)) {
    body.set(name, value);
  }
  try {
    return await answer(await fetch(path, { method: 'POST', body }));
  } catch {
    return {
      ok: false as const,
      error: 'The server did not answer, so nothing was saved. Try again.',
    };
  }
}

function send(entry: Queued) {
  const { path, field, value } = request(entry);
  return post(path, { [field]: value }) as Promise<EditResult>;
}

export async function upload(target: EditTarget, kind: UploadKind, file: Blob) {
  status.set({ state: 'saving' });
  const result = await post('/edit/upload', { target: targetOf(target), kind, file });
  if ('upload' in result) {
    return result.upload;
  }
  refuse('ok' in result && !result.ok ? result.error : 'The image was not stored.');
  return null;
}

export async function perform(label: string, path: string, fields: Record<string, string>) {
  status.set({ state: 'saving' });
  const result = await post(path, fields);
  if ('error' in result) {
    refuse(result.error);
    return false;
  }
  await session!.revalidate();
  status.set({ state: 'saved', label, origin: 'edit' });
  return true;
}
function record({ change, origin }: Queued, saved: boolean) {
  const { undo, redo } = stacks.get();
  if (origin === 'edit') {
    if (saved) {
      stacks.set({ undo: [...undo, change].slice(-50), redo: [] });
    }
  } else if ((origin === 'undo') === saved) {
    stacks.set({ undo, redo: [...redo, change] });
  } else {
    stacks.set({ undo: [...undo, change], redo });
  }
}

async function run() {
  while (queue.length > 0) {
    const [entry] = queue;
    status.set({ state: 'saving' });
    const result = await send(entry);
    record(entry, result.ok);
    if (result.ok) {
      const { change, origin } = entry;
      await ('moves' in change && change.moves
        ? session!.navigate(change.moves[origin === 'undo' ? 1 : 0])
        : session!.revalidate());
    } else {
      refusal = result.error;
    }
    queue.shift();
    setTimeout(
      () => pendingEdits.set(pendingEdits.get().filter((edit) => edit.id !== entry.id)),
      result.ok ? HOLD_MS : 0,
    );
    if (queue.length === 0) {
      status.set(
        refusal === null
          ? { state: 'saved', label: entry.change.label, origin: entry.origin }
          : { state: 'refused', reason: refusal },
      );
    }
  }
}

function enqueue(entry: Omit<Queued, 'id'>) {
  refusal = null;
  for (const snapshot of beforeChange) {
    snapshot();
  }
  const key = entry.origin === 'edit' && slot(entry.change);
  const waiting =
    key && queue.slice(1).find((queued) => queued.origin === 'edit' && slot(queued.change) === key);
  if (waiting && 'patch' in waiting.change && 'patch' in entry.change) {
    const { patch } = entry.change;
    waiting.change = { ...entry.change, inverse: waiting.change.inverse };
    pendingEdits.set(
      pendingEdits.get().map((edit) => (edit.id === waiting.id ? { ...edit, patch } : edit)),
    );
    return;
  }
  const { change } = entry;
  const [patch] = shown(entry);
  if (patch && JSON.stringify(pendingEdits.get().at(-1)?.patch) === JSON.stringify(patch)) {
    return;
  }
  const id = nextId++;
  pendingEdits.set([
    ...pendingEdits
      .get()
      .filter(
        (edit) =>
          'patch' in change ||
          targetOf(edit.patch.target) !== targetOf(change.target) ||
          queue.some((queued) => queued.id === edit.id),
      ),
    ...shown(entry).map((patch) => ({ id, patch })),
  ]);
  queue.push({ ...entry, id });
  if (queue.length === 1) {
    void run();
  }
}

export function refuse(reason: string) {
  refusal = reason;
  if (queue.length === 0) {
    status.set({ state: 'refused', reason });
  }
}

export function useSaveStatus() {
  return useStore(status);
}

export function commit(change: Change) {
  enqueue({ change, origin: 'edit' });
}

export function step(from: 'undo' | 'redo') {
  const current = stacks.get();
  const change = current[from].at(-1);
  if (change) {
    stacks.set({ ...current, [from]: current[from].slice(0, -1) });
    enqueue({ change, origin: from });
  }
}

export function useUndo() {
  const { undo, redo } = useStore(stacks);
  return { last: undo.at(-1)?.label, next: redo.at(-1)?.label };
}

export function saveSetting<K extends SettingKey>(
  key: K,
  current: Values[K],
  value: Values[K],
  label: string = SETTINGS[key].label,
) {
  if (JSON.stringify(value) === JSON.stringify(current)) {
    return true;
  }
  const refused = problem(key, value);
  if (refused) {
    refuse(refused);
    return false;
  }
  const target = { kind: 'setting' as const, key };
  commit({ label, patch: { target, value }, inverse: { target, value: current } });
  return true;
}

export function useSettingSave<K extends SettingKey>(key: K) {
  const current = useSetting(key);
  return (value: Values[K], label?: string) => saveSetting(key, current, value, label);
}

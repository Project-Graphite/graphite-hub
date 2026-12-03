import { createStore, useStore } from '../live';
import { problem, SETTINGS, type SettingKey, type Values } from '../settings';
import { UPLOAD_LIMIT, UPLOAD_TOO_LARGE, type UploadKind } from '../profile';
import type { EditPatch, EditResult, EditTarget } from './contract';
import { pendingEdits, saveStatus as status, useSetting, type SaveStatus } from './EditProvider';

export type Change =
  | { label: string; patch: EditPatch; inverse: EditPatch; moves?: [string, string] }
  | { label: string; target: EditTarget; restore: number; previous: number };

type Origin = Extract<SaveStatus, { state: 'saved' }>['origin'];

interface Stacks {
  undo: Change[];
  redo: Change[];
}

interface Queued {
  id: number;
  change: Change;
  origin: Origin;
  page: string;
  before: Stacks;
}

export interface Session {
  csrf: string;
  revalidate: () => Promise<void>;
  navigate: (path: string) => Promise<void> | void;
}

const stacks = createStore<Stacks>({ undo: [], redo: [] });
const queue: Queued[] = [];
let sending = 0;
let refusal: string | null = null;
let settled: SaveStatus = { state: 'idle' };
let nextId = 1;
let page = '';
let session: Session | undefined;
let hop: string | null = null;
let leaving: { from: string; keepalive: boolean } | null = null;

export function whileLeaving(from: string, keepalive: boolean, work: () => void) {
  leaving = { from, keepalive };
  try {
    work();
  } finally {
    leaving = null;
  }
}

export function open(next: Session) {
  session = next;
}

export function visit(path: string) {
  page = path;
  return () => {
    if (page === path && path !== hop) {
      page = '';
      stacks.set({ undo: [], redo: [] });
    }
  };
}

function idle() {
  return queue.length === 0 && sending === 0;
}

function settle() {
  if (idle()) {
    status.set(refusal === null ? settled : { state: 'refused', reason: refusal });
  }
}

export function clear() {
  if (idle()) {
    refusal = null;
    settled = { state: 'idle' };
    status.set(settled);
  }
}

function begin() {
  if (status.get().state !== 'saving') {
    refusal = null;
  }
  status.set({ state: 'saving' });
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
  const body: unknown = response.headers.get('content-type')?.includes('json')
    ? await response.json()
    : null;
  if (typeof body === 'object' && body !== null && ('ok' in body || 'upload' in body)) {
    return body as EditResult | { upload: string };
  }
  return {
    ok: false,
    error:
      response.status === 403 || response.status === 404
        ? 'Your session has ended, so nothing was saved. Sign in again with ?graphite and make the change again.'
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
    return await answer(
      await fetch(path, {
        method: 'POST',
        body,
        keepalive: Boolean(leaving?.keepalive),
      }),
    );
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
  if (file.size > UPLOAD_LIMIT) {
    refuse(UPLOAD_TOO_LARGE);
    return null;
  }
  begin();
  sending++;
  const result = await post('/edit/upload', { target: targetOf(target), kind, file });
  sending--;
  if ('upload' in result) {
    setTimeout(settle);
    return result.upload;
  }
  refuse('ok' in result && !result.ok ? result.error : 'The image was not stored.');
  return null;
}

export async function perform(label: string, path: string, fields: Record<string, string>) {
  begin();
  sending++;
  const result = (await post(path, fields)) as { ok: true } | { ok: false; error: string };
  if (!result.ok) {
    sending--;
    refuse(result.error);
    return false;
  }
  await session!.revalidate();
  sending--;
  settled = { state: 'saved', label, origin: 'edit' };
  settle();
  return true;
}

function rollback({ change, origin, page: from, before }: Queued) {
  if (from !== page) {
    return;
  }
  const undo = stacks.get().undo.filter((other) => other !== change);
  const redo = stacks.get().redo.filter((other) => other !== change);
  stacks.set(
    origin === 'edit'
      ? { undo, redo: stacks.get().undo.at(-1) === change ? before.redo : redo }
      : origin === 'undo'
        ? { undo: undo.toSpliced(before.undo.length - 1, 0, change), redo }
        : { undo, redo: [...redo, change] },
  );
}

async function run() {
  while (queue.length > 0) {
    const [entry] = queue;
    status.set({ state: 'saving' });
    const result = await send(entry);
    const dropped =
      !result.ok && entry.origin === 'edit'
        ? queue.filter((queued) => queued !== entry && queued.change === entry.change)
        : [];
    if (result.ok) {
      const { change, origin } = entry;
      settled = { state: 'saved', label: change.label, origin };
      const path =
        'patch' in change
          ? change.moves?.[origin === 'undo' ? 1 : 0]
          : change.target.kind === 'profile'
            ? `/members/${change.target.handle}?edit`
            : undefined;
      if (path && entry.page === page) {
        page = path.split('?')[0];
        hop = page;
        await session!.navigate(path);
        hop = null;
      } else {
        await session!.revalidate();
      }
    } else {
      refusal = result.error;
      rollback(entry);
    }
    queue.splice(0, queue.length, ...queue.slice(1).filter((queued) => !dropped.includes(queued)));
    const done = [entry, ...dropped].map((queued) => queued.id);
    setTimeout(
      () => pendingEdits.set(pendingEdits.get().filter((edit) => !done.includes(edit.id))),
      result.ok ? 1000 : 0,
    );
    settle();
  }
}

function enqueue(entry: Pick<Queued, 'change' | 'origin'>) {
  for (const snapshot of beforeChange) {
    snapshot();
  }
  const before = stacks.get();
  const { undo, redo } = before;
  const from = leaving?.from ?? page;
  const waiting = queue.slice(1).at(-1);
  if (
    from === page &&
    entry.origin === 'edit' &&
    waiting?.origin === 'edit' &&
    slot(waiting.change) === slot(entry.change) &&
    undo.at(-1) === waiting.change &&
    'patch' in waiting.change &&
    'patch' in entry.change
  ) {
    const { patch } = entry.change;
    waiting.change = { ...entry.change, inverse: waiting.change.inverse };
    stacks.set({ undo: [...undo.slice(0, -1), waiting.change], redo });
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
  if (from === page) {
    stacks.set(
      entry.origin === 'edit'
        ? { undo: [...undo, change].slice(-50), redo: [] }
        : entry.origin === 'undo'
          ? { undo: undo.slice(0, -1), redo: [...redo, change] }
          : { undo: [...undo, change], redo: redo.slice(0, -1) },
    );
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
  begin();
  queue.push({ ...entry, id, page: from, before });
  if (queue.length === 1) {
    void run();
  }
}

export function refuse(reason: string) {
  refusal = reason;
  settle();
}

export function useSaveStatus() {
  return useStore(status);
}

export function commit(change: Change) {
  enqueue({ change, origin: 'edit' });
}

export function step(from: 'undo' | 'redo') {
  const change = stacks.get()[from].at(-1);
  if (change) {
    enqueue({ change, origin: from });
  }
}

export function useUndo() {
  const { undo, redo } = useStore(stacks);
  return { last: undo.at(-1)?.label, next: redo.at(-1)?.label };
}

export function useSettingSave<K extends SettingKey>(key: K) {
  const current = useSetting(key);
  return (value: Values[K], label: string = SETTINGS[key].label) => {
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
  };
}

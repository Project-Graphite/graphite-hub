import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useMatches, useNavigate, useSearchParams } from 'react-router';
import { useRoot } from '../hub';
import { createStore, useStore } from '../live';
import type { Block, ProfileFields } from '../profile';
import type { PublicValues, SettingKey, Values } from '../settings';
import { siteDefaults } from '../site';
import type { Directory, Viewer } from '../types';
import type { EditPatch, ProjectFields } from './contract';

type Kit = typeof import('./kit');

export interface PendingEdit {
  id: number;
  patch: EditPatch;
}

export const pendingEdits = createStore<PendingEdit[]>([]);

export type SaveStatus =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; label: string; origin: 'edit' | 'undo' | 'redo' }
  | { state: 'refused'; reason: string };

export const saveStatus = createStore<SaveStatus>({ state: 'idle' });

const EditContext = createContext<{
  allowed: boolean;
  pinned: boolean;
  kit: Kit | null;
  menu: HTMLElement | null;
}>({ allowed: false, pinned: false, kit: null, menu: null });

export function mayEdit(
  viewer: Viewer | null | undefined,
  { members, projects }: Pick<Directory, 'members' | 'projects'>,
  pathname: string,
) {
  if (!viewer || viewer.owner) {
    return Boolean(viewer);
  }
  const self = members.find((member) => member.github.toLowerCase() === viewer.login.toLowerCase());
  return Boolean(
    self &&
    (pathname === self.path ||
      pathname === `/members/${self.handle}` ||
      projects.some((project) => project.owner === self.handle && project.path === pathname)),
  );
}

export function typing(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  );
}

export function useEditToggle() {
  const { allowed, pinned } = useContext(EditContext);
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const editing = allowed && (pinned || params.has('edit'));
  const toggle = useCallback(() => {
    const rest = new URLSearchParams(params);
    rest.delete('edit');
    const kept = rest.toString();
    void navigate(
      { pathname, search: editing ? kept && `?${kept}` : `?edit${kept && `&${kept}`}` },
      { replace: true, preventScrollReset: true },
    );
  }, [params, pathname, navigate, editing]);
  return { allowed: allowed && !pinned, editing, toggle };
}

function EditKey() {
  const { allowed, toggle } = useEditToggle();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!allowed) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key === 'e' &&
        location.pathname === pathname &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.defaultPrevented &&
        !typing(event.target) &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault();
        toggle();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [allowed, toggle, pathname]);
  return null;
}

export function EditProvider({ children }: { children: ReactNode }) {
  const root = useRoot();
  const { pathname } = useLocation();
  const allowed =
    Boolean(root) && mayEdit(root!.viewer, root!.directory, pathname.replace(/(.)\/$/, ''));
  const [params] = useSearchParams();
  const pinned = useMatches().some((match) => match.id === 'routes/admin');
  const wanted = allowed && (pinned || params.has('edit'));
  const [kit, setKit] = useState<Kit | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const { state } = useStore(saveStatus);
  useEffect(() => {
    if (wanted && !kit) {
      void import('./kit').then(setKit);
    }
  }, [wanted, kit]);
  const value = useMemo(
    () => ({ allowed, pinned, kit: wanted && !pinned ? kit : null, menu }),
    [allowed, pinned, wanted, kit, menu],
  );
  return (
    <EditContext value={value}>
      {children}
      <EditKey />
      {kit && (wanted || state === 'saving' || state === 'refused') && (
        <kit.EditBar menu={setMenu} editing={wanted} />
      )}
    </EditContext>
  );
}

export function PageTools({ children }: { children: ReactNode }) {
  const { menu } = useContext(EditContext);
  return menu && createPortal(children, menu);
}

export function useEditKit() {
  return useContext(EditContext).kit;
}

export function useSiteKit() {
  const { kit } = useContext(EditContext);
  return useRoot()?.viewer?.owner ? kit : null;
}

function overlaid<T extends Partial<Values>>(stored: T, edits: PendingEdit[]) {
  return edits.reduce<T>(
    (values, { patch }) =>
      patch.target.kind === 'setting' && 'value' in patch
        ? { ...values, [patch.target.key]: patch.value }
        : values,
    stored,
  );
}

export function useSettings(): PublicValues {
  const root = useRoot();
  const matches = useMatches();
  const edits = useStore(pendingEdits);
  return useMemo(
    () =>
      overlaid(
        root
          ? Object.assign(
              {},
              ...matches.map(
                (match) =>
                  (match.loaderData as { settings?: Partial<PublicValues> } | undefined)?.settings,
              ),
            )
          : siteDefaults(),
        edits,
      ),
    [root, matches, edits],
  );
}

export const EverySetting = createContext<Values | null>(null);

export function useSetting<K extends SettingKey>(key: K) {
  const every = useContext(EverySetting);
  const shown: Partial<Values> = useSettings();
  const edits = useStore(pendingEdits);
  return useMemo(
    () => (every ? overlaid(every, edits) : shown)[key] as Values[K],
    [every, shown, edits, key],
  );
}
export function usePendingProfile(handle: string) {
  const edits = useStore(pendingEdits);
  return useMemo(
    () =>
      edits.reduce<{ fields: Partial<ProfileFields>; blocks?: Block[] }>(
        (draft, { patch }) =>
          patch.target.kind === 'profile' && patch.target.handle === handle && !('value' in patch)
            ? {
                fields: { ...draft.fields, ...('fields' in patch ? patch.fields : undefined) },
                blocks: ('blocks' in patch ? patch.blocks : undefined) ?? draft.blocks,
              }
            : draft,
        { fields: {} },
      ),
    [edits, handle],
  );
}

function onProject(
  patch: EditPatch,
): patch is Extract<EditPatch, { fields: Partial<ProjectFields> }> {
  return patch.target.kind === 'project';
}

export function usePendingProjects() {
  const edits = useStore(pendingEdits);
  return useMemo(
    () =>
      edits.reduce<Record<string, Partial<ProjectFields>>>(
        (drafts, { patch }) =>
          onProject(patch)
            ? {
                ...drafts,
                [patch.target.slug]: { ...drafts[patch.target.slug], ...patch.fields },
              }
            : drafts,
        {},
      ),
    [edits],
  );
}

export function usePendingProject(slug: string) {
  const drafts = usePendingProjects();
  return useMemo(() => drafts[slug] ?? {}, [drafts, slug]);
}

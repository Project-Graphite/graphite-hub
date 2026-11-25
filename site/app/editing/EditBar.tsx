import { useEffect } from 'react';
import { useLocation, useNavigate, useRevalidator } from 'react-router';
import { Icon } from './icons';
import { useRoot } from '../hub';
import { typing, useEditToggle } from './EditProvider';
import { History } from './History';
import { PageMenu } from './PageMenu';
import { open, step, useSaveStatus, useUndo, visit } from './useSave';

function onKey(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  if (typing(event.target) || !(event.metaKey || event.ctrlKey) || (key !== 'z' && key !== 'y')) {
    return;
  }
  event.preventDefault();
  step(key === 'y' || event.shiftKey ? 'redo' : 'undo');
}

export function EditBar({ menu }: { menu: (panel: HTMLElement | null) => void }) {
  const status = useSaveStatus();
  const { last, next } = useUndo();
  const { allowed, toggle } = useEditToggle();
  const csrf = useRoot()?.csrf ?? '';
  const { revalidate } = useRevalidator();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    open({
      csrf,
      revalidate,
      navigate: (path) =>
        navigate(path, { replace: true, preventScrollReset: true, defaultShouldRevalidate: true }),
    });
  }, [csrf, revalidate, navigate]);
  useEffect(() => visit(pathname), [pathname]);
  useEffect(() => {
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="edit-bar" role="toolbar" aria-label="Editing">
      <span className="edit-state" data-state={status.state} role="status">
        <i />
        {status.state === 'idle' && 'editing'}
        {status.state === 'saving' && 'saving'}
        {status.state === 'saved' && (
          <>
            {{ edit: 'saved', undo: 'undone', redo: 'redone' }[status.origin]}
            <span className="edit-what">{status.label}</span>
          </>
        )}
        {status.state === 'refused' && <span role="alert">{status.reason}</span>}
      </span>
      <span className="edit-actions">
        <button
          type="button"
          className="edit-action"
          disabled={!last}
          title={last ? `Undo: ${last} (Ctrl+Z)` : 'Nothing to undo'}
          onClick={() => step('undo')}
        >
          <Icon name="undo" />
          undo
        </button>
        <button
          type="button"
          className="edit-action edit-redo"
          disabled={!next}
          aria-label="Redo"
          title={next ? `Redo: ${next} (Ctrl+Shift+Z)` : 'Nothing to redo'}
          onClick={() => step('redo')}
        >
          <Icon name="undo" />
        </button>
        <History />
        <PageMenu slot={menu} />
        {allowed && (
          <button type="button" className="edit-done" title="Leave editing (E)" onClick={toggle}>
            done
          </button>
        )}
      </span>
    </div>
  );
}

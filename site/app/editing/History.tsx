import { useState } from 'react';
import { clock, day } from '../format';
import { SETTINGS } from '../settings';
import type { EditTarget, EditVersion } from './contract';
import { usePopover } from './Picker';
import { commit, refuse, targetOf } from './useSave';

function labelOf(target: EditTarget) {
  switch (target.kind) {
    case 'setting':
      return SETTINGS[target.key].label;
    case 'profile':
      return 'Member page';
    case 'project':
      return 'Project';
  }
}

export function History() {
  const [versions, setVersions] = useState<EditVersion[] | null>(null);
  const { id, trigger, panel } = usePopover<HTMLDivElement>(async (opened) => {
    setVersions(null);
    const targets = new Set(
      [...document.querySelectorAll<HTMLElement>('[data-edit-target]')].map(
        (node) => node.dataset.editTarget!,
      ),
    );
    const response = await fetch(
      `/edit/history?${new URLSearchParams([...targets].map((target) => ['target', target]))}`,
    ).catch(() => null);
    if (response?.ok) {
      setVersions(((await response.json()) as { versions: EditVersion[] }).versions);
      return;
    }
    opened.hidePopover();
    refuse(
      response
        ? `The server answered ${response.status}, so the history is not shown.`
        : 'The server did not answer, so the history is not shown. Try again.',
    );
  });
  const current = (target: EditTarget) =>
    versions!.find((version) => targetOf(version.target) === targetOf(target))!.id;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="edit-action"
        popoverTarget={id}
        aria-haspopup="dialog"
      >
        history
      </button>
      <div ref={panel} id={id} popover="auto" className="edit-history" aria-label="History">
        {versions === null ? (
          <p className="edit-history-note">loading</p>
        ) : versions.length === 0 ? (
          <p className="edit-history-note">Nothing on this page has been changed yet.</p>
        ) : (
          <ol>
            {versions.map((version) => (
              <li key={version.id}>
                <strong>{labelOf(version.target)}</strong>
                <span className="when">
                  {day(version.at)} {clock(version.at)}, {version.by}
                </span>
                {current(version.target) === version.id ? (
                  <span className="now">now</span>
                ) : (
                  <button
                    type="button"
                    className="edit-action"
                    onClick={() => {
                      panel.current?.hidePopover();
                      setVersions(null);
                      commit({
                        label: `${labelOf(version.target)} restored`,
                        target: version.target,
                        restore: version.id,
                        previous: current(version.target),
                      });
                    }}
                  >
                    restore
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}

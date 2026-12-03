import { useEffect } from 'react';
import { menuKey } from '../components/kit/basics';
import { usePopover } from './Picker';

export function PageMenu({ slot }: { slot: (panel: HTMLElement | null) => void }) {
  const { id, trigger, panel } = usePopover<HTMLDivElement>((menu) =>
    menu.querySelector<HTMLElement>('button')?.focus(),
  );
  useEffect(() => {
    slot(panel.current);
    return () => slot(null);
  }, [slot, panel]);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="edit-action edit-page"
        popoverTarget={id}
        aria-haspopup="menu"
      >
        this page
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label="This page"
        className="edit-menu"
        onKeyDown={(event) => menuKey(event, event.currentTarget)}
      />
    </>
  );
}

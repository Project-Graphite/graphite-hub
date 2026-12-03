import {
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { menuKey } from '../components/kit/basics';
import { SETTINGS, type KeyOfKind } from '../settings';
import { useSetting } from './EditProvider';
import { targetOf, useSettingSave } from './useSave';

const GAP = 6;
const MARGIN = 8;

export function usePopover<Panel extends HTMLElement>(opened: (panel: Panel) => void) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<Panel>(null);
  const onOpen = useEffectEvent(opened);

  useEffect(() => {
    const node = panel.current;
    if (!node) {
      return;
    }
    const hide = (event: Event) => {
      if ((event as ToggleEvent).newState === 'open') {
        node.style.visibility = 'hidden';
      }
    };
    const place = (event: Event) => {
      const anchor = trigger.current?.getBoundingClientRect();
      if ((event as ToggleEvent).newState !== 'open' || !anchor) {
        return;
      }
      const { width, height } = node.getBoundingClientRect();
      const below = anchor.bottom + GAP + height <= innerHeight - MARGIN;
      node.style.top = below ? `${anchor.bottom + GAP}px` : 'auto';
      node.style.bottom = below ? 'auto' : `${innerHeight - anchor.top + GAP}px`;
      node.style.left = `${Math.max(MARGIN, Math.min(anchor.left, innerWidth - width - MARGIN))}px`;
      node.style.visibility = '';
      onOpen(node);
    };
    node.addEventListener('beforetoggle', hide);
    node.addEventListener('toggle', place);
    return () => {
      node.removeEventListener('beforetoggle', hide);
      node.removeEventListener('toggle', place);
    };
  }, []);

  return { id, trigger, panel };
}

interface PickerProps<T extends string> {
  label: string;
  value: T;
  options: readonly T[];
  choose: (next: T) => void;
  target?: string;
  render?: (option: T) => ReactNode;
}

export function Picker<T extends string>({
  label,
  value,
  options,
  choose,
  target,
  render = (option) => option,
}: PickerProps<T>) {
  const { id, trigger, panel } = usePopover<HTMLSpanElement>((list) =>
    list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus(),
  );
  const shown = render(value);

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: at + 1,
      ArrowRight: at + 1,
      ArrowUp: at - 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: all.length - 1,
    }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="pick"
        popoverTarget={id}
        aria-haspopup="listbox"
        aria-label={`${label}: ${typeof shown === 'string' ? shown : value}`}
        data-edit-target={target}
      >
        {shown}
      </button>
      <span
        ref={panel}
        id={id}
        popover="auto"
        role="listbox"
        aria-label={label}
        className="pick-list"
        onKeyDown={onKeyDown}
      >
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="option"
            aria-selected={option === value}
            onClick={() => {
              panel.current?.hidePopover();
              choose(option);
            }}
          >
            {render(option)}
          </button>
        ))}
      </span>
    </>
  );
}

export function ChoiceSetting({ setting }: { setting: KeyOfKind<'choice'> }) {
  const { label, options } = SETTINGS[setting];
  return (
    <Picker
      label={label}
      value={useSetting(setting)}
      options={options}
      choose={useSettingSave(setting)}
      target={targetOf({ kind: 'setting', key: setting })}
    />
  );
}

export function Choices({
  label,
  items,
  toggle,
  className,
  children,
}: {
  label: string;
  items: { id: string; label: string; on: boolean }[];
  toggle: (id: string) => void;
  className?: string;
  children: ReactNode;
}) {
  const { id, trigger, panel } = usePopover<HTMLSpanElement>((menu) =>
    menu.querySelector<HTMLElement>('button')?.focus(),
  );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        popoverTarget={id}
        aria-haspopup="menu"
        aria-label={label}
        title={label}
      >
        {children}
      </button>
      <span
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="edit-menu"
        onKeyDown={(event) => menuKey(event, event.currentTarget)}
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitemcheckbox"
            aria-checked={item.on}
            onClick={() => toggle(item.id)}
          >
            {item.label}
          </button>
        ))}
      </span>
    </>
  );
}

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type ElementType,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router';
import { SETTINGS, type KeyOfKind } from '../settings';
import { useSetting } from './EditProvider';
import { refuse, targetOf, useSettingSave, whileLeaving } from './useSave';

export function escaped(text: string) {
  return text.replace(/[&<>]/g, (character) => `&#${character.charCodeAt(0)};`);
}

export function pasteOneLine(event: ClipboardEvent<HTMLElement>) {
  event.preventDefault();
  document.execCommand(
    'insertText',
    false,
    event.clipboardData.getData('text/plain').replace(/\s*[\r\n]+\s*/g, ' '),
  );
}

export function useUnsaved(
  element: RefObject<HTMLElement | null>,
  openRef: RefObject<boolean>,
  commit: (node: HTMLElement) => void,
) {
  const { pathname } = useLocation();
  const flush = useEffectEvent((node: HTMLElement, keepalive: boolean) => {
    if (openRef.current) {
      openRef.current = false;
      whileLeaving(pathname, keepalive, () => commit(node));
    }
  });
  useEffect(() => {
    const node = element.current!;
    const hide = () => flush(node, true);
    addEventListener('pagehide', hide);
    return () => {
      removeEventListener('pagehide', hide);
      flush(node, false);
    };
  }, [element]);
}

interface EditableTextProps {
  value: string;
  save: (next: string) => boolean;
  label: string;
  max: number;
  target?: string;
  as?: ElementType;
  className?: string;
  numeric?: boolean;
  multiline?: boolean;
  placeholder?: string;
  focused?: boolean;
  emptied?: () => void;
  entered?: () => void;
  left?: () => void;
}

function written(node: HTMLElement, multiline: boolean) {
  return multiline
    ? node.innerText
        .replace(/\r/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : (node.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function EditableText({
  value,
  save,
  label,
  max,
  target,
  as: Tag = 'span',
  className,
  numeric = false,
  multiline = false,
  placeholder = label,
  focused = false,
  emptied,
  entered,
  left,
}: EditableTextProps) {
  const element = useRef<HTMLElement>(null);
  const began = useRef('');
  const latest = useRef(value);
  const [initial] = useState(() => ({ __html: escaped(value) }));
  const kept = (node: HTMLElement) => {
    const text = written(node, multiline);
    return text !== began.current && text !== value && save(text) ? text : value;
  };
  const open = useRef(false);
  useUnsaved(element, open, kept);

  useLayoutEffect(() => {
    latest.current = value;
    const node = element.current;
    if (node && document.activeElement !== node && written(node, multiline) !== value) {
      node.textContent = value;
    }
  }, [value, multiline]);

  useEffect(() => {
    const node = element.current;
    if (!node) {
      return;
    }
    if (focused) {
      node.focus();
    }
    const limit = (event: InputEvent) => {
      if (!event.inputType.startsWith('insert')) {
        return;
      }
      const incoming = event.data ?? event.dataTransfer?.getData('text/plain') ?? '';
      const selected = getSelection()?.toString().length ?? 0;
      if ((node.textContent ?? '').length - selected + incoming.length > max) {
        event.preventDefault();
        refuse(`${label} holds ${max} characters.`);
      }
    };
    node.addEventListener('beforeinput', limit);
    return () => node.removeEventListener('beforeinput', limit);
  }, [label, max, focused]);

  return (
    <Tag
      ref={element}
      className={className}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={!numeric}
      role="textbox"
      aria-label={label}
      aria-multiline={multiline}
      inputMode={numeric ? 'numeric' : undefined}
      enterKeyHint={multiline ? undefined : 'done'}
      data-edit-text=""
      data-edit-target={target}
      data-placeholder={placeholder}
      dangerouslySetInnerHTML={initial}
      onFocus={(event: FocusEvent<HTMLElement>) => {
        began.current = written(event.currentTarget, multiline);
      }}
      onBlur={(event: FocusEvent<HTMLElement>) => {
        const node = event.currentTarget;
        node.textContent = open.current ? kept(node) : value;
        open.current = false;
        setTimeout(() => {
          if (document.activeElement !== node && written(node, multiline) !== latest.current) {
            node.textContent = latest.current;
          }
        });
        left?.();
      }}
      onInput={() => {
        open.current = true;
      }}
      onPaste={multiline ? undefined : pasteOneLine}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          return;
        }
        const node = event.currentTarget;
        if (event.key === 'Escape') {
          event.stopPropagation();
          node.textContent = value;
          node.blur();
        } else if (event.key === 'Enter' && (!multiline || event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          node.blur();
          entered?.();
        } else if (event.key === 'Backspace' && emptied && node.textContent === '') {
          event.preventDefault();
          open.current = false;
          emptied();
        }
      }}
    />
  );
}

export function TextSetting({
  setting,
  as,
  className,
  placeholder,
}: {
  setting: KeyOfKind<'text'>;
  as?: ElementType;
  className?: string;
  placeholder?: string;
}) {
  const { label, max } = SETTINGS[setting];
  return (
    <EditableText
      value={useSetting(setting)}
      save={useSettingSave(setting)}
      label={label}
      max={max}
      target={targetOf({ kind: 'setting', key: setting })}
      as={as}
      className={className}
      placeholder={placeholder}
    />
  );
}

export function NumberSetting({ setting }: { setting: KeyOfKind<'number'> }) {
  const save = useSettingSave(setting);
  const { label, max } = SETTINGS[setting];
  return (
    <EditableText
      value={String(useSetting(setting))}
      save={(text) => save(/^\d+$/.test(text) ? Number(text) : NaN)}
      label={label}
      max={String(max).length}
      target={targetOf({ kind: 'setting', key: setting })}
      numeric
    />
  );
}

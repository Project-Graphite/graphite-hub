import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFetcher } from 'react-router';
import { Segmented } from '../components/kit/controls';
import { Fact } from '../components/kit/page';
import { useSetting } from '../editing';
import {
  ChoiceSetting,
  escaped,
  NumberSetting,
  pasteOneLine,
  targetOf,
  TextSetting,
  useSettingSave,
  useUnsaved,
} from '../editing/kit';
import { useRoot } from '../hub';
import { fill, SETTINGS, type KeyOfKind } from '../settings';
import { describeScope, parseScope } from '../subscribe';
import type { loader } from '../routes/admin';
import { Sends, when } from './Sends';

type Data = Awaited<ReturnType<typeof loader>>;
type Kind = keyof Data['mail'];
type TemplateKey = KeyOfKind<'text'>;

function token(name: string) {
  const chip = document.createElement('span');
  chip.className = 'mail-token';
  chip.contentEditable = 'false';
  chip.dataset.name = name;
  chip.textContent = name;
  return chip;
}

function Template({ setting, values }: { setting: TemplateKey; values: Record<string, string> }) {
  const value = useSetting(setting);
  const save = useSettingSave(setting);
  const { label, variables } = SETTINGS[setting];
  const box = useRef<HTMLSpanElement>(null);
  const element = useRef<HTMLSpanElement>(null);
  const began = useRef('');
  const [open, setOpen] = useState(false);
  const [initial] = useState(() => ({ __html: escaped(fill(value, values)) }));

  useLayoutEffect(() => {
    const node = element.current;
    if (node && !box.current!.contains(document.activeElement)) {
      node.textContent = fill(value, values);
    }
  }, [value, values]);

  const written = (node: HTMLElement) =>
    [...node.childNodes]
      .map((child) =>
        child instanceof HTMLElement && child.dataset.name
          ? `{{${child.dataset.name}}}`
          : (child.textContent ?? ''),
      )
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  const kept = (node: HTMLElement) => {
    const text = written(node);
    return text !== began.current && text !== value && save(text) ? text : value;
  };
  const unsaved = useRef(false);
  useUnsaved(element, unsaved, kept);

  return (
    <span
      ref={box}
      onFocus={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) {
          return;
        }
        const node = element.current!;
        node.replaceChildren(
          ...value
            .split(/\{\{(\w+)\}\}/)
            .map((part, index) => (index % 2 === 1 ? token(part) : part)),
        );
        getSelection()?.selectAllChildren(node);
        getSelection()?.collapseToEnd();
        began.current = written(node);
        unsaved.current = true;
        setOpen(true);
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget)) {
          return;
        }
        const node = element.current!;
        node.textContent = fill(unsaved.current ? kept(node) : value, values);
        unsaved.current = false;
        setOpen(false);
      }}
    >
      <span
        ref={element}
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck
        role="textbox"
        aria-label={label}
        enterKeyHint="done"
        data-edit-text=""
        data-edit-target={targetOf({ kind: 'setting', key: setting })}
        data-placeholder={label}
        dangerouslySetInnerHTML={initial}
        onPaste={pasteOneLine}
        onMouseDown={(event) => {
          if (document.activeElement !== event.currentTarget) {
            event.preventDefault();
            event.currentTarget.focus();
          }
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) {
            return;
          }
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.currentTarget.replaceChildren(value);
            event.currentTarget.blur();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {open && (
        <span className="mail-variables" role="group" aria-label="Insert a variable">
          {variables.map((name) => (
            <button
              key={name}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                const range = getSelection()?.getRangeAt(0);
                if (range && element.current?.contains(range.commonAncestorContainer)) {
                  const chip = token(name);
                  range.deleteContents();
                  range.insertNode(chip);
                  range.setStartAfter(chip);
                  range.collapse(true);
                }
              }}
            >
              {name}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function Body({ html }: { html: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(html);
  const [slots, setSlots] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const frame = box.current!;
    if (!frame.contains(document.activeElement)) {
      setShown(html);
      return;
    }
    const leave = (event: FocusEvent) => {
      if (!frame.contains(event.relatedTarget as Node | null)) {
        setShown(html);
      }
    };
    frame.addEventListener('focusout', leave);
    return () => frame.removeEventListener('focusout', leave);
  }, [html]);
  useLayoutEffect(() => {
    setSlots([...box.current!.querySelectorAll<HTMLElement>('[data-slot]')]);
  }, [shown]);
  return (
    <>
      <div
        ref={box}
        className="mail-body"
        dangerouslySetInnerHTML={{ __html: shown }}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) {
            event.preventDefault();
          }
        }}
      />
      {slots.map((slot) =>
        createPortal(
          <Template
            setting={slot.dataset.slot as TemplateKey}
            values={JSON.parse(slot.dataset.values!) as Record<string, string>}
          />,
          slot,
        ),
      )}
    </>
  );
}

export default function Mail({ mail, email }: Pick<Data, 'mail' | 'email'>) {
  const root = useRoot()!;
  const [kind, setKind] = useState<Kind>('post');
  const test = useFetcher<{ ok?: string; error?: string }>();
  const { body, values } = mail[kind];
  const failed = email.recent.filter((send) => send.status !== 'sent' && send.status !== 'queued');

  return (
    <div className="mail">
      <p className="mail-sender">
        Mail goes out as <TextSetting setting="email.from.name" />, and replies go to{' '}
        <TextSetting setting="email.reply_to" placeholder="the sender" />. At most{' '}
        <NumberSetting setting="email.hourly" /> leave in an hour. The weekly digest goes out on{' '}
        <ChoiceSetting setting="email.digest.day" /> at{' '}
        <NumberSetting setting="email.digest.hour" />
        :00 UTC
        {email.nextDigestAt && `, next on ${when(email.nextDigestAt)}`}.
      </p>

      <div className="mail-window">
        <div className="mail-bar">
          <Segmented
            options={[
              ['post', 'new post'],
              ['digest', 'digest'],
              ['confirm', 'confirmation'],
            ]}
            value={kind}
            choose={setKind}
            label="Email"
          />
          <span className="mail-hint">click any outlined text to rewrite it</span>
        </div>
        <dl className="mail-head">
          <dt>subject</dt>
          <dd>
            <Template key={kind} setting={`email.${kind}.subject`} values={values} />
          </dd>
        </dl>
        <Body key={kind} html={body} />
        <test.Form method="post" className="mail-foot">
          <input type="hidden" name="csrf" value={root.csrf ?? ''} />
          <input type="hidden" name="intent" value="test-email" />
          <input type="hidden" name="kind" value={kind} />
          <label htmlFor="mail-test">send this one to</label>
          <input
            id="mail-test"
            type="email"
            name="to"
            defaultValue={email.testTo}
            placeholder="you@somewhere.com"
            autoComplete="email"
            className="field"
            required
          />
          <button type="submit" className="chip-button" disabled={test.state !== 'idle'}>
            {test.state !== 'idle' ? 'sending' : 'send a test'}
          </button>
          <span role="status">
            {test.data?.ok && <span className="text-live">{test.data.ok}</span>}
            {test.data?.error && <span className="text-danger">{test.data.error}</span>}
          </span>
        </test.Form>
      </div>

      <div className="mail-facts">
        <Fact value={email.confirmed} label="confirmed" />
        <Fact value={email.pending} label="waiting to confirm" />
        <Fact value={email.each} label="per post" />
        <Fact value={email.weekly} label="weekly" />
        <Fact value={email.unsubscribed} label="left" />
        <Fact value={email.sends.queued} label="queued" />
        <Fact value={email.sends.today} label="sent today" />
      </div>
      {email.scopes.length > 0 && (
        <div className="chips scopes">
          {email.scopes.map(({ scope, count }) => (
            <span key={scope} className="tag">
              {describeScope(parseScope(scope) ?? { kind: 'all' }, root.directory)}
              <b>{count}</b>
            </span>
          ))}
        </div>
      )}
      <h3 className="admin-label">recent sends</h3>
      {email.recent.length === failed.length ? (
        <p className="admin-quiet">Nothing has been sent yet.</p>
      ) : (
        <Sends sends={email.recent.filter((send) => !failed.includes(send))} />
      )}
    </div>
  );
}

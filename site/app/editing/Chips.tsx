import { useRef, useState } from 'react';
import { Icon } from './icons';
import { httpsUrl } from '../profile-rules';
import type { MemberLink } from '../types';
import { EditableText } from './EditableText';
import { usePopover } from './Picker';
import { refuse } from './useSave';

interface ChipsProps {
  label: string;
  item: string;
  items: string[];
  change: (next: string[], what: string) => void;
  limit: number;
  max: number;
}

export function Chips({ label, item, items, change, limit, max }: ChipsProps) {
  const list = useRef<HTMLUListElement>(null);
  const [adding, setAdding] = useState(false);
  const full = items.length >= limit;
  const focus = (index: number) =>
    list.current?.querySelectorAll<HTMLElement>('[data-edit-text]')[index]?.focus();
  const without = (index: number) => {
    change(
      items.filter((_, at) => at !== index),
      `${items[index]} removed`,
    );
    focus(Math.max(0, index - 1));
  };

  return (
    <ul ref={list} className="tags edit-chips" aria-label={label}>
      {items.map((value, index) => (
        <li key={`${index} ${value}`} className="tag">
          <EditableText
            value={value}
            label={`${item} ${index + 1}`}
            max={max}
            emptied={() => without(index)}
            save={(next) => {
              if (next === '') {
                without(index);
              } else if (items.includes(next)) {
                refuse(`${next} is already there.`);
                return false;
              } else {
                change(
                  items.map((other, at) => (at === index ? next : other)),
                  `${value} renamed to ${next}`,
                );
              }
              return true;
            }}
          />
        </li>
      ))}
      {adding && !full && (
        <li key={`new ${items.length}`} className="tag">
          <EditableText
            value=""
            label={`New ${item}`}
            placeholder={item}
            max={max}
            focused
            left={() => setAdding(false)}
            entered={() => setAdding(true)}
            save={(next) => {
              if (items.includes(next)) {
                refuse(`${next} is already there.`);
                return false;
              }
              change([...items, next], `${next} added`);
              return true;
            }}
          />
        </li>
      )}
      {!full && (
        <li>
          <button
            type="button"
            className="edit-add"
            aria-label={`Add ${item}`}
            title={`Add ${item}`}
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" />
          </button>
        </li>
      )}
    </ul>
  );
}

function LinkChip({
  link,
  label,
  save,
  remove,
}: {
  link: MemberLink | null;
  label: string;
  save: (next: MemberLink) => boolean;
  remove?: () => void;
}) {
  const { id, trigger, panel } = usePopover<HTMLFormElement>((form) =>
    form.querySelector('input')?.focus(),
  );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={link ? 'btn' : 'edit-add'}
        popoverTarget={id}
        aria-label={link ? `Edit the link ${link.label}` : label}
        title={link ? 'Edit this link' : label}
      >
        {link ? link.label : <Icon name="plus" />}
      </button>
      <form
        ref={panel}
        id={id}
        popover="auto"
        className="edit-fields"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const next = {
            label: String(form.get('label')).trim(),
            url: String(form.get('url')).trim(),
          };
          if (!next.label || !httpsUrl(next.url)) {
            refuse('A link needs a label and an https or mailto address.');
          } else if (save(next)) {
            event.currentTarget.hidePopover();
            if (!link) {
              event.currentTarget.reset();
            }
          }
        }}
      >
        <label>
          label
          <input name="label" defaultValue={link?.label} maxLength={30} required />
        </label>
        <label>
          address
          <input
            name="url"
            type="url"
            defaultValue={link?.url}
            placeholder="https://"
            maxLength={500}
            required
          />
        </label>
        <span className="edit-fields-actions">
          {remove && (
            <button type="button" className="edit-action" onClick={remove}>
              remove
            </button>
          )}
          <button type="submit" className="edit-done">
            {link ? 'keep' : 'add'}
          </button>
        </span>
      </form>
    </>
  );
}

export function LinkChips({
  links,
  change,
  limit,
}: {
  links: MemberLink[];
  change: (next: MemberLink[], what: string) => boolean;
  limit: number;
}) {
  return (
    <div className="link-row">
      {links.map((link, index) => (
        <LinkChip
          key={`${index} ${link.label} ${link.url}`}
          link={link}
          label={link.label}
          save={(next) =>
            change(
              links.map((other, at) => (at === index ? next : other)),
              `${next.label} changed`,
            )
          }
          remove={() =>
            change(
              links.filter((_, at) => at !== index),
              `${link.label} removed`,
            )
          }
        />
      ))}
      {links.length < limit && (
        <LinkChip
          link={null}
          label="Add a link"
          save={(next) => change([...links, next], `${next.label} added`)}
        />
      )}
    </div>
  );
}

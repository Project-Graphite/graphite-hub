import {
  Fragment,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { moved } from '../components/kit/controls';
import { SETTINGS, type KeyOfKind } from '../settings';
import { useSetting } from './EditProvider';
import { beforeChange, targetOf, useSettingSave } from './useSave';

export interface ArrangeEntry {
  id: string;
  label: string;
  node: ReactNode;
  hidden?: boolean;
  tools?: ReactNode;
}

interface ArrangeProps {
  label: string;
  layout: 'block' | 'inline';
  target?: string;
  items: ArrangeEntry[];
  move: (ids: string[], what: string) => void;
  toggle?: (id: string, what: string) => void;
  remove?: (id: string, what: string) => void;
  between?: (index: number) => ReactNode;
  inert?: boolean;
}

interface Drag {
  id: string;
  to: number;
  x: number;
  y: number;
  active: boolean;
  frame: number;
}

const EDGE = 72;

function still() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function Arrange({
  label,
  layout,
  target,
  items,
  move,
  toggle,
  remove,
  between,
  inert = false,
}: ArrangeProps) {
  const list = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const before = useRef<{ at: number; rects: Map<string, DOMRect> } | null>(null);
  const refocus = useRef<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const hint = useId();
  const order = items.map((item) => item.id).join(' ');

  const nodes = () => [
    ...(list.current?.querySelectorAll<HTMLElement>(':scope > [data-arrange-item]') ?? []),
  ];

  useEffect(() => {
    const snapshot = () => {
      before.current = {
        at: performance.now(),
        rects: new Map(
          nodes().map((node) => [node.dataset.arrangeItem!, node.getBoundingClientRect()]),
        ),
      };
    };
    beforeChange.add(snapshot);
    return () => {
      beforeChange.delete(snapshot);
    };
  }, []);

  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    for (const node of nodes()) {
      const id = node.dataset.arrangeItem!;
      const old = was && performance.now() - was.at < 1000 ? was.rects.get(id) : undefined;
      const now = node.getBoundingClientRect();
      if (old && !still() && (old.left !== now.left || old.top !== now.top)) {
        node.animate(
          [
            { transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` },
            { transform: 'none' },
          ],
          { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
      if (refocus.current === id) {
        refocus.current = null;
        node.querySelector<HTMLElement>('.arrange-grip')?.focus();
      }
    }
    if (refocus.current !== null) {
      refocus.current = null;
      list.current?.querySelector<HTMLElement>('button')?.focus();
    }
  }, [order]);

  const say = (what: string) => {
    setSaid(what);
    return what;
  };

  const shift = (from: number, to: number) => {
    if (to !== from && to >= 0 && to < items.length) {
      move(
        moved(
          items.map((item) => item.id),
          from,
          to,
        ),
        say(`${items[from].label} moved to ${to + 1} of ${items.length}`),
      );
    }
  };

  const place = () => {
    const state = drag.current;
    if (!state) {
      return;
    }
    const from = nodes().findIndex((node) => node.dataset.arrangeItem === state.id);
    const rects = nodes().map((node) => node.getBoundingClientRect());
    const found = rects.findIndex((rect) =>
      layout === 'block'
        ? state.y < rect.top + rect.height / 2
        : state.y < rect.top || (state.y <= rect.bottom && state.x < rect.left + rect.width / 2),
    );
    state.to = found === -1 ? rects.length : found;
    if (ghost.current) {
      ghost.current.style.transform = `translate(${state.x + 14}px, ${state.y + 14}px)`;
    }
    const line = marker.current;
    if (!line) {
      return;
    }
    const last = state.to === rects.length;
    const rect = rects[last ? rects.length - 1 : state.to];
    line.hidden = state.to === from || state.to === from + 1 || !rect;
    if (line.hidden) {
      return;
    }
    const gap = layout === 'block' ? 8 : 5;
    if (layout === 'block') {
      line.style.transform = `translate(${rect.left}px, ${(last ? rect.bottom + gap : rect.top - gap) - 1}px)`;
      line.style.width = `${rect.width}px`;
      line.style.height = '2px';
    } else {
      line.style.transform = `translate(${(last ? rect.right + gap : rect.left - gap) - 1}px, ${rect.top}px)`;
      line.style.width = '2px';
      line.style.height = `${rect.height}px`;
    }
  };

  const stop = () => {
    const state = drag.current;
    if (state) {
      cancelAnimationFrame(state.frame);
    }
    drag.current = null;
    setDragging(null);
  };

  const scroll = () => {
    const state = drag.current;
    if (!state?.active) {
      return;
    }
    const pull =
      state.y < EDGE
        ? state.y - EDGE
        : state.y > innerHeight - EDGE
          ? state.y - innerHeight + EDGE
          : 0;
    if (pull !== 0) {
      scrollBy(0, Math.round(pull / 3));
      place();
    }
    state.frame = requestAnimationFrame(scroll);
  };

  useEffect(() => {
    if (!dragging) {
      return;
    }
    const cancel = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        stop();
      }
    };
    addEventListener('keydown', cancel, true);
    return () => removeEventListener('keydown', cancel, true);
  }, [dragging]);

  const settle = useEffectEvent(place);
  useLayoutEffect(() => {
    if (dragging) {
      settle();
    }
  }, [dragging]);

  const grip = (item: ArrangeEntry, index: number) => ({
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        id: item.id,
        to: index,
        x: event.clientX,
        y: event.clientY,
        active: false,
        frame: 0,
      };
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      const state = drag.current;
      if (!state) {
        return;
      }
      if (!state.active && Math.hypot(event.clientX - state.x, event.clientY - state.y) < 5) {
        return;
      }
      state.x = event.clientX;
      state.y = event.clientY;
      if (!state.active) {
        state.active = true;
        setDragging(state.id);
        state.frame = requestAnimationFrame(scroll);
      }
      place();
    },
    onPointerUp() {
      const state = drag.current;
      if (state?.active) {
        place();
      }
      stop();
      const from = items.findIndex((entry) => entry.id === state?.id);
      if (state?.active && from !== -1) {
        shift(from, state.to > from ? state.to - 1 : state.to);
      }
    },
    onPointerCancel: stop,
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      const to = {
        ArrowUp: index - 1,
        ArrowLeft: index - 1,
        ArrowDown: index + 1,
        ArrowRight: index + 1,
        Home: 0,
        End: items.length - 1,
      }[event.key];
      if (to !== undefined) {
        event.preventDefault();
        refocus.current = item.id;
        shift(index, to);
      }
    },
  });

  const moving = items.find((item) => item.id === dragging);

  return (
    <>
      <div
        ref={list}
        className="arrange"
        role="list"
        aria-label={label}
        data-layout={layout}
        data-edit-target={target}
      >
        {items.map((item, index) => (
          <Fragment key={item.id}>
            {between?.(index)}
            <div
              role="listitem"
              className="arrange-item"
              data-arrange-item={item.id}
              data-off={item.hidden || undefined}
              data-dragging={dragging === item.id || undefined}
            >
              <span className="arrange-tools">
                <button
                  type="button"
                  className="arrange-grip"
                  aria-label={`Move ${item.label}`}
                  aria-describedby={hint}
                  title="Drag to move"
                  {...grip(item, index)}
                >
                  <Icon name="drag" />
                </button>
                {item.tools}
                {toggle && (
                  <button
                    type="button"
                    className="arrange-eye"
                    aria-pressed={Boolean(item.hidden)}
                    aria-label={`Hide ${item.label}`}
                    title={item.hidden ? 'Show' : 'Hide'}
                    onClick={() =>
                      toggle(item.id, say(`${item.label} ${item.hidden ? 'shown' : 'hidden'}`))
                    }
                  >
                    <Icon name={item.hidden ? 'eyeOff' : 'eye'} />
                  </button>
                )}
                {remove && (
                  <button
                    type="button"
                    className="arrange-remove"
                    aria-label={`Remove ${item.label}`}
                    title="Remove"
                    onClick={() => {
                      refocus.current = (items[index + 1] ?? items[index - 1])?.id ?? '';
                      remove(item.id, say(`${item.label} removed`));
                    }}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </span>
              <div className="arrange-body" inert={inert}>
                {item.node || (
                  <span className="arrange-empty">{item.label}, nothing to show yet</span>
                )}
              </div>
            </div>
          </Fragment>
        ))}
        {between?.(items.length)}
        <span id={hint} hidden>
          Drag, or press the arrow keys, to move it.
        </span>
        {moving &&
          createPortal(
            <>
              <div ref={ghost} className="arrange-ghost" aria-hidden="true">
                <Icon name="drag" />
                {moving.label}
              </div>
              <div ref={marker} className="arrange-marker" aria-hidden="true" hidden />
            </>,
            document.body,
          )}
      </div>
      <span className="arrange-said" role="status">
        {said}
      </span>
    </>
  );
}

export function OrderSetting({
  setting,
  layout,
  labels,
  render,
}: {
  setting: KeyOfKind<'order'>;
  layout: 'block' | 'inline';
  labels: Record<string, string>;
  render: (id: string) => ReactNode;
}) {
  const save = useSettingSave(setting);
  const items = useSetting(setting);
  return (
    <Arrange
      label={SETTINGS[setting].label}
      layout={layout}
      inert={layout === 'inline'}
      target={targetOf({ kind: 'setting', key: setting })}
      items={items.map((item) => ({
        id: item.id,
        hidden: !item.on,
        label: labels[item.id],
        node: render(item.id),
      }))}
      move={(ids, what) =>
        save(
          ids.map((id) => items.find((item) => item.id === id)!),
          what,
        )
      }
      toggle={(id, what) =>
        save(
          items.map((item) => (item.id === id ? { ...item, on: !item.on } : item)),
          what,
        )
      }
    />
  );
}

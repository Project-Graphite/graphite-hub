import { menuKey } from '../components/kit/basics';
import { Icon } from './icons';
import { BLOCK_LABEL, BLOCK_TYPES, type BlockType } from '../profile';
import { usePopover } from './Picker';

export function BlockInserter({
  present,
  insert,
}: {
  present: BlockType[];
  insert: (type: BlockType) => void;
}) {
  const { id, trigger, panel } = usePopover<HTMLDivElement>((menu) =>
    menu.querySelector<HTMLElement>('button')?.focus(),
  );
  return (
    <div className="block-inserter" role="listitem">
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-haspopup="menu"
        aria-label="Add a block here"
        title="Add a block here"
      >
        <Icon name="plus" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label="Blocks"
        className="edit-menu"
        onKeyDown={(event) => menuKey(event, event.currentTarget)}
      >
        {BLOCK_TYPES.filter(
          (type) => ['gallery', 'text', 'quote', 'embed'].includes(type) || !present.includes(type),
        ).map((type) => (
          <button
            key={type}
            type="button"
            role="menuitem"
            onClick={() => {
              panel.current?.hidePopover();
              insert(type);
            }}
          >
            {BLOCK_LABEL[type]}
          </button>
        ))}
      </div>
    </div>
  );
}

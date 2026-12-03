import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { menuKey } from '../components/kit/basics';
import { Icon } from './icons';
import {
  aliasProblem,
  blocksProblem,
  defaultBlocks,
  newBlock,
  shortLinkProblem,
} from '../profile-rules';
import {
  BLOCK_LABEL,
  embedSource,
  LIMITS,
  uploadUrl,
  type Block,
  type BlockType,
  type ProfileFields,
  type ShortLink,
  type UploadKind,
} from '../profile';
import { ACCENTS } from '../settings';
import type { Member } from '../types';
import { Arrange } from './Arrange';
import { BlockInserter } from './BlockInserter';
import { Chips, LinkChips } from './Chips';
import { EditableImage } from './EditableImage';
import { EditableText } from './EditableText';
import { Picker, usePopover } from './Picker';
import { saveProject } from './ProjectEditing';
import { commit, perform, refuse, targetOf, upload } from './useSave';

export interface ProfileDraft {
  fields: ProfileFields;
  blocks: Block[];
}

export function profileEditor(handle: string, draft: ProfileDraft) {
  const target = { kind: 'profile' as const, handle };
  const change = (
    { fields, blocks }: { fields?: Partial<ProfileFields>; blocks?: Block[] },
    label: string,
    moves?: [string, string],
  ) => {
    const problem =
      blocks &&
      blocksProblem(
        blocks,
        new Set(
          blocks.flatMap((block) =>
            block.type === 'gallery' ? block.images.map((image) => image.upload) : [],
          ),
        ),
      );
    if (problem) {
      refuse(problem);
      return false;
    }
    const inverse = {
      target,
      ...(fields && {
        fields: Object.fromEntries(
          Object.keys(fields).map((key) => [key, draft.fields[key as keyof ProfileFields]]),
        ),
      }),
      ...(blocks && { blocks: draft.blocks }),
    };
    const patch = { target, ...(fields && { fields }), ...(blocks && { blocks }) };
    if (JSON.stringify(inverse) !== JSON.stringify(patch)) {
      commit({ label, patch, inverse, moves });
    }
    return true;
  };
  return {
    draft,
    handle,
    target: targetOf(target),
    change,
    fields: (fields: Partial<ProfileFields>, label: string, moves?: [string, string]) =>
      change({ fields }, label, moves),
    blocks: (blocks: Block[], label: string) => change({ blocks }, label),
    block: (next: Block, label: string) =>
      change({ blocks: draft.blocks.map((block) => (block.id === next.id ? next : block)) }, label),
    store: (kind: UploadKind, file: Blob) => upload(target, kind, file),
  };
}
export type ProfileEditor = ReturnType<typeof profileEditor>;

const EMPTY: Partial<Record<BlockType, string>> = {
  projects: 'Projects you are credited on appear here.',
  github: 'Your GitHub numbers appear here once they sync.',
  timeline: 'Releases appear here once one of your projects publishes one.',
  writing: 'Your posts appear here once you publish one.',
};

type BlockOf<Type extends BlockType> = Extract<Block, { type: Type }>;

function Stack({ block, editor }: { block: BlockOf<'stack'>; editor: ProfileEditor }) {
  const list = useRef<HTMLDListElement>(null);
  const refocus = useRef<number | null>(null);
  const groups = (next: BlockOf<'stack'>['groups'], label: string) =>
    editor.block({ ...block, groups: next }, label);
  useLayoutEffect(() => {
    if (refocus.current !== null) {
      list.current
        ?.querySelectorAll<HTMLElement>(':scope > div > dt > [data-edit-text]')
        [refocus.current]?.focus();
      refocus.current = null;
    }
  }, [block.groups.length]);
  return (
    <dl ref={list} className="stack">
      {block.groups.map((group, index) => (
        <div key={`${index} ${group.group}`}>
          <dt>
            <EditableText
              value={group.group}
              label={`Stack group ${index + 1}`}
              max={30}
              emptied={() => {
                refocus.current = Math.max(index - 1, 0);
                groups(
                  block.groups.filter((_, at) => at !== index),
                  `${group.group} removed`,
                );
              }}
              save={(next) =>
                groups(
                  next === ''
                    ? block.groups.filter((_, at) => at !== index)
                    : block.groups.map((other, at) =>
                        at === index ? { ...other, group: next } : other,
                      ),
                  next === '' ? `${group.group} removed` : `${group.group} renamed`,
                )
              }
            />
          </dt>
          <dd>
            <Chips
              label={`${group.group} items`}
              item="item"
              items={group.items}
              limit={LIMITS.stackItems}
              max={40}
              change={(items, what) =>
                groups(
                  block.groups.map((other, at) => (at === index ? { ...other, items } : other)),
                  what,
                )
              }
            />
          </dd>
        </div>
      ))}
      {block.groups.length < LIMITS.stackGroups && (
        <div>
          <dt>
            <EditableText
              key={block.groups.length}
              value=""
              label="New stack group"
              placeholder="add a group, like languages"
              max={30}
              save={(next) =>
                next === '' ||
                groups([...block.groups, { group: next, items: [] }], `${next} added`)
              }
            />
          </dt>
        </div>
      )}
    </dl>
  );
}

function Gallery({ block, editor }: { block: BlockOf<'gallery'>; editor: ProfileEditor }) {
  const images = (next: BlockOf<'gallery'>['images'], label: string) =>
    editor.block({ ...block, images: next }, label);
  const latest = useRef({ block, images });
  useEffect(() => {
    latest.current = { block, images };
  });
  return (
    <div className="gallery">
      <Arrange
        label="Gallery images"
        layout="inline"
        items={block.images.map((image, index) => ({
          id: image.upload,
          label: image.caption || `image ${index + 1}`,
          node: (
            <figure>
              <img src={uploadUrl(image.upload, 'gallery', 'small')} alt={image.caption} />
              <figcaption>
                <EditableText
                  value={image.caption}
                  label={`Caption of image ${index + 1}`}
                  placeholder="add a caption"
                  max={140}
                  save={(caption) =>
                    images(
                      block.images.map((other) =>
                        other.upload === image.upload ? { ...other, caption } : other,
                      ),
                      'Caption',
                    )
                  }
                />
              </figcaption>
            </figure>
          ),
        }))}
        move={(ids, what) =>
          images(
            ids.map((id) => block.images.find((image) => image.upload === id)!),
            what,
          )
        }
        remove={(id, what) =>
          images(
            block.images.filter((image) => image.upload !== id),
            what,
          )
        }
      />
      {block.images.length < LIMITS.gallery && (
        <EditableImage
          label="images"
          multiple
          className="gallery-add"
          store={async (file) => {
            const stored = await editor.store('gallery', file);
            if (stored) {
              latest.current.images(
                [...latest.current.block.images, { upload: stored, caption: '' }],
                'Image added',
              );
            }
          }}
        />
      )}
    </div>
  );
}

function Embed({ block, editor }: { block: BlockOf<'embed'>; editor: ProfileEditor }) {
  const { id, trigger, panel } = usePopover<HTMLFormElement>((form) =>
    form.querySelector('input')?.focus(),
  );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label="Change what is embedded"
        title="Change what is embedded"
      >
        <Icon name="link" />
      </button>
      <form
        ref={panel}
        id={id}
        popover="auto"
        className="edit-fields"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          if (
            editor.block(
              {
                ...block,
                url: String(form.get('url')).trim(),
                title: String(form.get('title')).trim(),
              },
              'Embed',
            )
          ) {
            event.currentTarget.hidePopover();
          }
        }}
      >
        <label>
          address
          <input name="url" type="url" defaultValue={block.url} maxLength={500} required />
        </label>
        <label>
          title
          <input name="title" defaultValue={block.title} maxLength={LIMITS.title} required />
        </label>
        <span className="edit-fields-actions">
          <button type="submit" className="edit-done">
            keep
          </button>
        </span>
      </form>
    </>
  );
}

function Chosen({
  block,
  editor,
  credited,
}: {
  block: BlockOf<'projects'>;
  editor: ProfileEditor;
  credited: { slug: string; name: string }[];
}) {
  const { id, trigger, panel } = usePopover<HTMLDivElement>((menu) =>
    menu.querySelector<HTMLElement>('button')?.focus(),
  );
  const shown = block.slugs ?? credited.map((project) => project.slug);
  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label="Choose the projects shown"
        title="Choose the projects shown"
      >
        <Icon name="chevron" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="menu"
        aria-label="Projects shown"
        className="edit-menu"
        onKeyDown={(event) => menuKey(event, event.currentTarget)}
      >
        {credited.map((project) => (
          <button
            key={project.slug}
            type="button"
            role="menuitemcheckbox"
            aria-checked={shown.includes(project.slug)}
            onClick={() =>
              editor.block(
                {
                  ...block,
                  slugs: shown.includes(project.slug)
                    ? shown.filter((slug) => slug !== project.slug)
                    : credited.flatMap(({ slug }) =>
                        slug === project.slug || shown.includes(slug) ? [slug] : [],
                      ),
                },
                `${project.name} ${shown.includes(project.slug) ? 'hidden' : 'shown'}`,
              )
            }
          >
            {project.name}
          </button>
        ))}
        {block.slugs !== null && (
          <button
            type="button"
            role="menuitem"
            onClick={() => editor.block({ ...block, slugs: null }, 'Every project shown')}
          >
            show every project, new ones too
          </button>
        )}
      </div>
    </>
  );
}

function ShortLinks({
  handle,
  alias,
  links,
}: {
  handle: string;
  alias: string | null;
  links: ShortLink[];
}) {
  const { id, trigger, panel } = usePopover<HTMLFormElement>((form) =>
    form.querySelector('input')?.focus(),
  );
  const send = (intent: string, link: ShortLink, label: string) =>
    perform(label, `/members/${handle}/links`, {
      intent,
      name: link.name,
      url: link.url,
      listed: String(link.listed),
    });
  if (!alias) {
    return (
      <p className="edit-invite">
        Short links hang off your alias. Give the page one in its address above, and they can be
        added here.
      </p>
    );
  }
  return (
    <ul className="short-links">
      {links.map((link) => (
        <li key={link.name} data-off={!link.listed || undefined}>
          <span className="rule-link">
            /{alias}/go/{link.name}
          </span>
          <span className="host">{new URL(link.url).host}</span>
          <span className="arrange-tools">
            <button
              type="button"
              aria-pressed={!link.listed}
              aria-label={`Hide ${link.name} from the page`}
              title={
                link.listed ? 'Hide from the page; the link keeps working' : 'Show on the page'
              }
              onClick={() =>
                void send(
                  'link',
                  { ...link, listed: !link.listed },
                  `${link.name} ${link.listed ? 'hidden' : 'shown'}`,
                )
              }
            >
              <Icon name={link.listed ? 'eye' : 'eyeOff'} />
            </button>
            <button
              type="button"
              aria-label={`Remove ${link.name}`}
              title="Remove"
              onClick={() => void send('unlink', link, `${link.name} removed`)}
            >
              <Icon name="close" />
            </button>
          </span>
        </li>
      ))}
      {links.length < LIMITS.shortLinks && (
        <li>
          <button
            ref={trigger}
            type="button"
            className="edit-add"
            popoverTarget={id}
            aria-label="Add a short link"
            title="Add a short link"
          >
            <Icon name="plus" />
          </button>
          <form
            ref={panel}
            id={id}
            popover="auto"
            className="edit-fields"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const fields = new FormData(form);
              const link = {
                name: String(fields.get('name')).trim(),
                url: String(fields.get('url')).trim(),
                listed: true,
              };
              const problem = shortLinkProblem(link);
              if (problem) {
                refuse(problem);
              } else if (await send('link', link, `${link.name} added`)) {
                form.hidePopover();
                form.reset();
              }
            }}
          >
            <label>
              /{alias}/go/
              <input name="name" placeholder="talk" maxLength={32} required />
            </label>
            <label>
              goes to
              <input name="url" type="url" placeholder="https://" maxLength={500} required />
            </label>
            <span className="edit-fields-actions">
              <button type="submit" className="edit-done">
                add
              </button>
            </span>
          </form>
        </li>
      )}
    </ul>
  );
}

function content(
  block: Block,
  editor: ProfileEditor,
  alias: string | null,
  shortLinks: ShortLink[],
): ReactNode {
  switch (block.type) {
    case 'bio':
      return (
        <EditableText
          as="p"
          className="prose-block"
          multiline
          value={editor.draft.fields.bio ?? ''}
          label="Bio"
          placeholder="Write a few lines about yourself."
          max={LIMITS.bio}
          target={editor.target}
          save={(bio) => editor.fields({ bio: bio || null }, 'Bio')}
        />
      );
    case 'stack':
      return <Stack block={block} editor={editor} />;
    case 'links':
      return (
        <LinkChips
          links={block.links}
          limit={LIMITS.links}
          change={(links, what) => editor.block({ ...block, links }, what)}
        />
      );
    case 'short-links':
      return <ShortLinks handle={editor.handle} alias={alias} links={shortLinks} />;
    case 'gallery':
      return <Gallery block={block} editor={editor} />;
    case 'text':
      return (
        <EditableText
          as="p"
          className="prose-block"
          multiline
          value={block.body}
          label="Text"
          placeholder="Write something."
          max={LIMITS.text}
          save={(body) => editor.block({ ...block, body }, 'Text')}
        />
      );
    case 'quote':
      return (
        <blockquote className="quote">
          <EditableText
            as="p"
            multiline
            value={block.text}
            label="Quote"
            placeholder="A line worth keeping."
            max={LIMITS.quote}
            save={(text) => editor.block({ ...block, text }, 'Quote')}
          />
          <EditableText
            as="cite"
            value={block.source}
            label="Source of the quote"
            placeholder="who said it"
            max={80}
            save={(source) => editor.block({ ...block, source }, 'Quote source')}
          />
        </blockquote>
      );
    case 'embed':
      return (
        <div className="embed">
          <iframe
            src={embedSource(block.url)}
            title={block.title}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
            allow="fullscreen; picture-in-picture"
          />
        </div>
      );
    default:
      return null;
  }
}

interface EditableBlocksProps {
  editor: ProfileEditor;
  alias: string | null;
  shortLinks: ShortLink[];
  credited: { slug: string; name: string }[];
  hidden: { slug: string; name: string }[];
  view: (block: Block) => ReactNode;
  frame: (block: Block, label: ReactNode, content: ReactNode) => ReactNode;
}

export function EditableBlocks({
  editor,
  alias,
  shortLinks,
  credited,
  hidden,
  view,
  frame,
}: EditableBlocksProps) {
  const { blocks } = editor.draft;
  return (
    <Arrange
      label="Blocks of the page"
      layout="block"
      target={editor.target}
      items={blocks.map((block) => ({
        id: block.id,
        label: block.type === 'text' && block.title ? block.title : BLOCK_LABEL[block.type],
        tools:
          block.type === 'embed' ? (
            <Embed block={block} editor={editor} />
          ) : block.type === 'projects' ? (
            <>
              <Picker
                label="Layout"
                value={block.layout}
                options={['windows', 'rows']}
                choose={(layout) => editor.block({ ...block, layout }, `Projects as ${layout}`)}
              />
              <Chosen block={block} editor={editor} credited={credited} />
            </>
          ) : undefined,
        node: frame(
          block,
          block.type === 'text' ? (
            <EditableText
              value={block.title}
              label="Heading of the text"
              placeholder="text"
              max={LIMITS.title}
              save={(title) => editor.block({ ...block, title }, 'Heading')}
            />
          ) : (
            BLOCK_LABEL[block.type]
          ),
          <>
            {content(block, editor, alias, shortLinks) ?? view(block) ?? (
              <p className="edit-invite">{EMPTY[block.type]}</p>
            )}
            {block.type === 'projects' && hidden.length > 0 && (
              <p className="edit-hidden">
                hidden from the site
                {hidden.map((project) => (
                  <button
                    key={project.slug}
                    type="button"
                    className="rule-link"
                    onClick={() =>
                      saveProject(
                        project.slug,
                        { listed: false },
                        { listed: true },
                        `${project.name} listed again`,
                      )
                    }
                  >
                    list {project.name} again
                  </button>
                ))}
              </p>
            )}
          </>,
        ),
      }))}
      move={(ids, what) =>
        editor.blocks(
          ids.map((id) => blocks.find((block) => block.id === id)!),
          what,
        )
      }
      remove={(id, what) =>
        editor.blocks(
          blocks.filter((block) => block.id !== id),
          what,
        )
      }
      between={(index) => (
        <BlockInserter
          present={blocks.map((block) => block.type)}
          insert={(type) =>
            editor.blocks(
              blocks.toSpliced(index, 0, newBlock(type, `${type}-${Date.now().toString(36)}`)),
              `${BLOCK_LABEL[type]} added`,
            )
          }
        />
      )}
    />
  );
}

export function memberParts(
  editor: ProfileEditor,
  member: Member,
  taken: { slugs: Set<string>; aliases: Set<string> },
  pathname: string,
  cover: ReactNode,
  avatar: ReactNode,
) {
  const { fields } = editor.draft;
  const store = (kind: 'avatar' | 'cover', label: string) => async (file: File) => {
    const stored = await editor.store(kind, file);
    if (stored) {
      editor.fields({ [`${kind}Upload`]: stored }, label);
    }
  };
  return {
    banner: (
      <EditableImage
        label="a cover"
        className="cover-edit"
        store={store('cover', 'Cover')}
        remove={
          cover
            ? { label: 'remove', act: () => editor.fields({ coverUpload: null }, 'Cover removed') }
            : undefined
        }
      >
        {cover}
      </EditableImage>
    ),
    path: (
      <>
        /
        <EditableText
          value={member.alias ?? ''}
          label="Alias"
          placeholder={`members/${member.handle}`}
          max={32}
          target={editor.target}
          save={(alias) => {
            const problem = alias && aliasProblem(alias, taken);
            if (problem) {
              refuse(problem);
              return false;
            }
            return editor.fields({ alias: alias || null }, 'Alias', [
              `${alias ? `/${alias}` : `/members/${member.handle}`}?edit`,
              `${pathname}?edit`,
            ]);
          }}
        />
      </>
    ),
    lead: (
      <EditableImage
        label="a picture"
        className="avatar-edit"
        store={store('avatar', 'Picture')}
        remove={
          fields.avatarUpload
            ? {
                label: 'use GitHub’s',
                act: () => editor.fields({ avatarUpload: null }, 'Picture from GitHub'),
              }
            : undefined
        }
        tools={
          <Picker
            label="Accent"
            value={member.accent}
            options={ACCENTS}
            choose={(accent) => editor.fields({ accent }, 'Accent')}
            render={(colour) => (
              <i
                className="swatch-dot"
                role="img"
                aria-label={`Accent ${colour}`}
                style={{ '--swatch': colour } as CSSProperties}
              />
            )}
          />
        }
      >
        {avatar}
      </EditableImage>
    ),
    title: (
      <EditableText
        value={member.name}
        label="Name"
        max={LIMITS.name}
        target={editor.target}
        save={(name) => editor.fields({ name: name || null }, 'Name')}
      />
    ),
    subtitle: (
      <EditableText
        value={member.headline ?? ''}
        label="Headline"
        placeholder="a line about what you do"
        max={LIMITS.headline}
        target={editor.target}
        save={(headline) => editor.fields({ headline: headline || null }, 'Headline')}
      />
    ),
    menu: (
      <>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={member.listed}
          onClick={() =>
            editor.fields(
              { listed: !member.listed },
              member.listed ? 'Unlisted from the members' : 'Listed among the members',
            )
          }
        >
          listed among the members
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() =>
            editor.change(
              {
                fields: { avatarUpload: null, coverUpload: null },
                blocks: defaultBlocks(editor.draft.blocks),
              },
              'Page reset to its defaults',
            )
          }
        >
          reset the page to its defaults
        </button>
      </>
    ),
  };
}

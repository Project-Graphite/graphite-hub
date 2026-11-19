import type { CSSProperties, ReactNode } from 'react';
import Status from '../components/Status';
import { PROJECT_LIMITS, STATUSES } from '../presentation';
import { ACCENTS } from '../settings';
import type { Member, Project, ProjectShowcase } from '../types';
import { Chips } from './Chips';
import type { ProjectFields } from './contract';
import { EditableImage } from './EditableImage';
import { EditableText } from './EditableText';
import { Choices, Picker } from './Picker';
import { commit, refuse, targetOf, upload } from './useSave';

const TAG = /^[a-z0-9][a-z0-9+.-]*$/;

function problem({ name, summary, tags, feature }: Partial<ProjectFields>) {
  const { name: named, summary: summed } = PROJECT_LIMITS;
  if (name !== undefined && (name.length < named.min || name.length > named.max)) {
    return `A name is ${named.min} to ${named.max} characters.`;
  }
  if (summary !== undefined && (summary.length < summed.min || summary.length > summed.max)) {
    return `A summary is ${summed.min} to ${summed.max} characters.`;
  }
  if (tags?.some((tag) => !TAG.test(tag))) {
    return 'A tag is lowercase letters, digits, dots, dashes or plus signs.';
  }
  if (feature && feature.note.length > PROJECT_LIMITS.note) {
    return `The feature note is at most ${PROJECT_LIMITS.note} characters.`;
  }
  return null;
}

export function saveProject(
  slug: string,
  current: Partial<ProjectFields>,
  change: Partial<ProjectFields>,
  label: string,
  moves?: [string, string],
) {
  const refused = problem(change);
  if (refused) {
    refuse(refused);
    return false;
  }
  const target = { kind: 'project' as const, slug };
  const inverse = Object.fromEntries(
    Object.keys(change).map((key) => [key, current[key as keyof ProjectFields]]),
  );
  if (JSON.stringify(inverse) !== JSON.stringify(change)) {
    commit({
      label,
      patch: { target, fields: change },
      inverse: { target, fields: inverse },
      moves,
    });
  }
  return true;
}

export function projectEditor(slug: string, draft: ProjectFields) {
  const target = { kind: 'project' as const, slug };
  return {
    draft,
    target: targetOf(target),
    fields: (change: Partial<ProjectFields>, label: string, moves?: [string, string]) =>
      saveProject(slug, draft, change, label, moves),
    store: (kind: 'cover' | 'screenshot', file: Blob) => upload(target, kind, file),
  };
}

export type ProjectEditor = ReturnType<typeof projectEditor>;

export function movePinned(ids: string[], orders: Record<string, number>, label: string) {
  const was = Object.keys(orders).sort((a, b) => orders[a] - orders[b]);
  const moved = ids.find(
    (id) =>
      ids.filter((other) => other !== id).join() === was.filter((other) => other !== id).join(),
  )!;
  const at = ids.indexOf(moved);
  const before = orders[ids[at - 1]] ?? -1;
  const after = orders[ids[at + 1]] ?? before + 20;
  const between = Math.floor((before + after) / 2);
  if (between > before && between < after) {
    saveProject(moved, { pinOrder: orders[moved] }, { pinOrder: between }, label);
  } else {
    ids.forEach((slug, index) =>
      saveProject(slug, { pinOrder: orders[slug] }, { pinOrder: (index + 1) * 10 }, label),
    );
  }
}

const STUDY = ['problem', 'approach', 'outcome'] as const;

export function projectParts(
  editor: ProjectEditor,
  project: Project,
  context: {
    owner: Member | undefined;
    showcase: ProjectShowcase | null;
    members: Member[];
    posts: { id: string; title: string }[];
    admin: boolean;
    pathname: string;
    nextPin: number;
  },
) {
  const { owner, showcase, members, posts, admin, pathname, nextPin } = context;
  const store = (kind: 'cover' | 'screenshot', label: string) => async (file: File) => {
    const stored = await editor.store(kind, file);
    if (stored) {
      editor.fields(
        kind === 'cover'
          ? { coverUpload: stored }
          : { feature: { ...editor.draft.feature, screenshot: stored } },
        label,
      );
    }
  };
  const feature = (change: Partial<ProjectFields['feature']>, label: string) =>
    editor.fields({ feature: { ...editor.draft.feature, ...change } }, label);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  return {
    cover: (children: ReactNode, className?: string) => (
      <EditableImage
        label="a cover"
        className={className}
        store={store('cover', 'Cover')}
        remove={
          project.coverUrl
            ? { label: 'remove', act: () => editor.fields({ coverUpload: null }, 'Cover removed') }
            : undefined
        }
        tools={
          <Picker
            label="Shown as"
            value={project.layout}
            options={['window', 'card']}
            choose={(layout) => editor.fields({ layout }, `Shown as a ${layout}`)}
          />
        }
      >
        {children}
      </EditableImage>
    ),
    title: (
      <EditableText
        value={project.name}
        label="Name"
        max={PROJECT_LIMITS.name.max}
        target={editor.target}
        save={(name) => editor.fields({ name }, 'Name')}
      />
    ),
    status: (
      <Picker
        label="Status"
        value={project.status}
        options={STATUSES}
        choose={(status) => editor.fields({ status }, 'Status')}
        render={(status) => <Status status={status} />}
      />
    ),
    summary: (
      <EditableText
        as="p"
        className="lede"
        value={project.summary}
        label="Summary"
        max={PROJECT_LIMITS.summary.max}
        save={(summary) => editor.fields({ summary }, 'Summary')}
      />
    ),
    tags: (
      <div className="project-tags">
        <Chips
          label="Tags"
          item="tag"
          items={project.tags}
          limit={PROJECT_LIMITS.tags}
          max={30}
          change={(tags, what) => editor.fields({ tags }, what)}
        />
      </div>
    ),
    shot: (children: ReactNode) => (
      <EditableImage
        label="a screenshot"
        className="shot-edit"
        store={store('screenshot', 'Screenshot')}
        remove={
          children
            ? { label: 'remove', act: () => feature({ screenshot: null }, 'Screenshot removed') }
            : undefined
        }
      >
        {children}
      </EditableImage>
    ),
    note: (
      <EditableText
        as="p"
        className="prose-block"
        multiline
        value={project.feature.note}
        label="Feature note"
        placeholder="Say what is worth a look here, or leave it empty."
        max={PROJECT_LIMITS.note}
        save={(note) => feature({ note }, 'Feature note')}
      />
    ),
    links: posts.length > 0 && (
      <Choices
        label="Link posts to the feature"
        className="pick"
        items={posts.map((post) => ({
          id: post.id,
          label: post.title,
          on: project.feature.posts.includes(post.id),
        }))}
        toggle={(id) =>
          feature(
            {
              posts: project.feature.posts.includes(id)
                ? project.feature.posts.filter((other) => other !== id)
                : [...project.feature.posts, id].slice(-PROJECT_LIMITS.posts),
            },
            'Linked posts',
          )
        }
      >
        link posts
      </Choices>
    ),
    study: showcase
      ? Object.fromEntries(
          STUDY.map((part) => [
            part,
            <EditableText
              key={part}
              as="p"
              multiline
              value={showcase[part]}
              label={`Case study, ${part}`}
              max={PROJECT_LIMITS[part].max}
              save={(text) =>
                editor.fields({ showcase: { ...showcase, [part]: text } }, `Case study, ${part}`)
              }
            />,
          ]),
        )
      : null,
    studyAction: showcase ? (
      <button
        type="button"
        className="rule-link mono-sm"
        onClick={() => editor.fields({ showcase: null }, 'Case study removed')}
      >
        remove it
      </button>
    ) : null,
    seed: (
      <button
        type="button"
        className="edit-invite rule-link"
        onClick={() =>
          editor.fields(
            {
              showcase: {
                problem: 'What was in the way before this project existed.',
                approach: 'How it was built, and the decisions that shaped it.',
                outcome: 'What it does now, and for whom.',
                contributions: [
                  {
                    github: owner?.github ?? project.authors[0],
                    summary: 'What this member built or decided here.',
                  },
                ],
              },
            },
            'Case study added',
          )
        }
      >
        Add a case study: the problem, the approach and the outcome
      </button>
    ),
    contribution: (index: number) =>
      showcase && (
        <EditableText
          as="p"
          multiline
          value={showcase.contributions[index].summary}
          label={`Contribution of ${showcase.contributions[index].github}`}
          max={PROJECT_LIMITS.contribution.max}
          save={(summary) =>
            editor.fields(
              {
                showcase: {
                  ...showcase,
                  contributions: showcase.contributions.map((other, at) =>
                    at === index ? { ...other, summary } : other,
                  ),
                },
              },
              'Contribution',
            )
          }
        />
      ),
    maintainer: admin && (
      <Picker
        label="Maintained by"
        value={project.owner}
        options={members.map((member) => member.handle)}
        choose={(handle) => editor.fields({ owner: handle }, 'Maintainer')}
        render={(handle) => members.find((member) => member.handle === handle)?.name ?? handle}
      />
    ),
    builders: admin && (
      <p className="panel-edit">
        <Choices
          label="Choose who built it"
          className="pick"
          items={members.map((member) => ({
            id: member.github,
            label: member.name,
            on: project.authors.some((login) => same(login, member.github)),
          }))}
          toggle={(github) =>
            editor.fields(
              {
                authors: project.authors.some((login) => same(login, github))
                  ? project.authors.filter((login) => !same(login, github))
                  : [...project.authors, github],
              },
              'Built by',
            )
          }
        >
          choose who built it
        </Choices>
      </p>
    ),
    menu: (
      <>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked
          onClick={() =>
            editor.fields({ listed: false }, `${project.name} hidden from the site`, [
              `${owner?.path ?? '/projects'}?edit`,
              `${pathname}?edit`,
            ])
          }
        >
          listed on the site
        </button>
        {admin && (
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={project.pinned}
            onClick={() =>
              editor.fields(
                { pinOrder: project.pinned ? null : nextPin },
                project.pinned ? 'No longer featured on home' : 'Featured on home',
              )
            }
          >
            featured on home
          </button>
        )}
        <span className="edit-swatches" role="group" aria-label="Accent">
          {ACCENTS.map((colour) => (
            <button
              key={colour}
              type="button"
              aria-pressed={project.accent === colour}
              aria-label={`Accent ${colour}`}
              style={{ '--swatch': colour } as CSSProperties}
              onClick={() =>
                editor.fields(
                  { accent: project.accent === colour ? null : colour },
                  project.accent === colour ? 'Accent of its maintainer' : 'Accent',
                )
              }
            />
          ))}
        </span>
      </>
    ),
  };
}

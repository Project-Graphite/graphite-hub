import { Fragment, type ReactNode } from 'react';
import { useEditKit, type ProfileEditor } from '../../editing';
import { BLOCK_LABEL, embedSource, uploadUrl, type Block, type ShortLink } from '../../profile';
import { useHub } from '../../hub';
import { TIMELINE_DAYS } from '../../site';
import type { Model } from '../../model';
import type { Member, Project } from '../../types';
import ProjectTile from '../ProjectTile';
import Section from '../Section';
import TagList from '../TagList';
import { useCountUp } from '../../motion/motion';
import { Button } from './basics';
import { WritingStrip } from './posts';
import { Window } from './projects';
import { ReleaseHistory } from './releases';

export interface PageProfile {
  bio: string | null;
  blocks: Block[];
  shortLinks: ShortLink[];
}

export function creditedProjects(hub: Model, member: Member): Project[] {
  return [...hub.projectsForMember(member), ...hub.epicsForMember(member)];
}

interface Context {
  hub: Model;
  member: Member;
  profile: PageProfile;
  today: string;
}

function projectsBody(block: Extract<Block, { type: 'projects' }>, { hub, member }: Context) {
  const credited = creditedProjects(hub, member);
  const projects =
    block.slugs === null
      ? credited
      : block.slugs.flatMap((slug) => credited.find((project) => project.slug === slug) ?? []);
  if (projects.length === 0) {
    return null;
  }
  return block.layout === 'windows' ? (
    <div className="band-grid two flush">
      {projects.map((project) => (
        <Window key={project.slug} project={project} owner={hub.memberByHandle(project.owner)} />
      ))}
    </div>
  ) : (
    <div className="nodes">
      {projects.map((project) => (
        <ProjectTile key={project.slug} project={project} />
      ))}
    </div>
  );
}

function timelineBody({ hub, member, today }: Context) {
  const releases = hub.releasesOwnedBy(member);
  return (
    releases.length > 0 && (
      <ReleaseHistory
        releases={releases}
        accentOf={() => member.accent}
        projectOf={(release) => hub.projectBySlug(release.project)}
        today={today}
        days={TIMELINE_DAYS}
        showProject
      />
    )
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const shown = useCountUp(value);
  return (
    <span className="stat">
      <b>{shown}</b>
      <span>{label}</span>
    </span>
  );
}

function body(block: Block, context: Context): ReactNode {
  const { member, profile } = context;
  switch (block.type) {
    case 'bio':
      return profile.bio && <p className="prose-block">{profile.bio}</p>;
    case 'projects':
      return projectsBody(block, context);
    case 'stack':
      return (
        block.groups.length > 0 && (
          <dl className="stack">
            {block.groups.map((group) => (
              <div key={group.group}>
                <dt>{group.group}</dt>
                <dd>
                  <TagList tags={group.items} />
                </dd>
              </div>
            ))}
          </dl>
        )
      );
    case 'github':
      return (
        <div className="stats">
          {member.publicRepos !== null && (
            <Stat value={member.publicRepos} label="public repositories" />
          )}
          {member.followers !== null && <Stat value={member.followers} label="followers" />}
          {member.joined && (
            <span className="stat">
              <b>{member.joined}</b>
              <span>on GitHub since</span>
            </span>
          )}
          <Button to={`https://github.com/${member.github}`}>github.com/{member.github} ↗</Button>
        </div>
      );
    case 'timeline':
      return timelineBody(context);
    case 'links':
      return (
        block.links.length > 0 && (
          <div className="link-row">
            {block.links.map((link) => (
              <Button key={link.url} to={link.url}>
                {link.label} ↗
              </Button>
            ))}
          </div>
        )
      );
    case 'short-links':
      return (
        member.alias &&
        profile.shortLinks.length > 0 && (
          <ul className="short-links">
            {profile.shortLinks.map((link) => (
              <li key={link.name}>
                <a href={`/${member.alias}/go/${link.name}`} className="rule-link">
                  /{member.alias}/go/{link.name}
                </a>
                <span className="host">{new URL(link.url).host}</span>
              </li>
            ))}
          </ul>
        )
      );
    case 'writing': {
      const posts = context.hub.postsBy(member);
      return posts.length > 0 && <WritingStrip posts={posts} label={`${member.name}'s posts`} />;
    }
    case 'gallery':
      return (
        block.images.length > 0 && (
          <div className="gallery">
            {block.images.map((image) => (
              <figure key={image.upload}>
                <a href={uploadUrl(image.upload, 'gallery')}>
                  <img
                    src={uploadUrl(image.upload, 'gallery', 'small')}
                    alt={image.caption}
                    loading="lazy"
                  />
                </a>
                {image.caption && <figcaption>{image.caption}</figcaption>}
              </figure>
            ))}
          </div>
        )
      );
    case 'text':
      return block.body && <p className="prose-block">{block.body}</p>;
    case 'quote':
      return (
        block.text && (
          <blockquote className="quote">
            <p>{block.text}</p>
            {block.source && <cite>{block.source}</cite>}
          </blockquote>
        )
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
  }
}

export function blockTitle(block: Block) {
  return block.type === 'text' && block.title ? block.title : BLOCK_LABEL[block.type];
}

function frame(block: Block, label: ReactNode, content: ReactNode) {
  return (
    <div id={block.id}>
      <Section label={label}>{content}</Section>
    </div>
  );
}

export function useRenderedBlocks(member: Member, profile: PageProfile, today: string) {
  const hub = useHub();
  const context = { hub, member, profile, today };
  return profile.blocks.flatMap((block) => {
    const content = body(block, context);
    return content ? [{ block, content }] : [];
  });
}

export function Blocks({
  member,
  profile,
  today,
  editor,
  hidden = [],
}: {
  member: Member;
  profile: PageProfile;
  today: string;
  editor?: ProfileEditor | null;
  hidden?: { slug: string; name: string }[];
}) {
  const hub = useHub();
  const kit = useEditKit();
  const context = { hub, member, profile, today };
  if (kit && editor) {
    return (
      <kit.EditableBlocks
        editor={editor}
        alias={member.alias}
        shortLinks={profile.shortLinks}
        credited={creditedProjects(hub, member)}
        hidden={hidden}
        view={(block) => body(block, context)}
        frame={frame}
      />
    );
  }
  return profile.blocks.map((block) => {
    const content = body(block, context);
    return (
      content && <Fragment key={block.id}>{frame(block, blockTitle(block), content)}</Fragment>
    );
  });
}

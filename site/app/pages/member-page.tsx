import { data, Link, useLocation } from 'react-router';
import { accentStyle, Avatar, Panel } from '../components/kit/basics';
import { blockTitle, Blocks, useRenderedBlocks } from '../components/kit/blocks';
import { Fact, PageHeader } from '../components/kit/page';
import { ChangelogPanel, RunningPanel } from '../components/kit/panels';
import { SubscribePanel } from '../components/kit/subscribe';
import { Page } from '../components/Shell';
import type { Hub } from '../context';
import { PageTools, useEditKit, usePendingProfile } from '../editing';
import { plural } from '../format';
import { useHub } from '../hub';
import { createModel } from '../model';
import { isRefused, uploadUrl, type ProfileFields } from '../profile';
import { RAIL_RELEASES } from '../site';
import type { Member } from '../types';
import { checkedForm } from './blog';

function mayEditMember({ viewer }: Hub, member: Member) {
  return Boolean(
    viewer && (viewer.owner || viewer.login.toLowerCase() === member.github.toLowerCase()),
  );
}

export function loadMember(hub: Hub, member: Member) {
  const { reads, directory, profiles } = hub;
  const owned = new Set(
    createModel(directory)
      .projectsOwnedBy(member)
      .map((project) => project.slug),
  );
  const editable = mayEditMember(hub, member);
  const { blocks, handle, ...fields } = profiles.read(member.handle);
  return {
    page: 'member' as const,
    handle,
    profile: { bio: fields.bio, blocks, shortLinks: profiles.shortLinks(handle, editable) },
    fields: editable ? fields : null,
    hidden: editable
      ? hub.projects
          .ownedBy(handle)
          .filter((project) => !project.listed)
          .map(({ slug, name }) => ({ slug, name }))
      : [],
    running: reads.running(directory).filter((running) => owned.has(running.slug)),
    today: new Date().toISOString().slice(0, 10),
  };
}

export async function memberAction(hub: Hub, member: Member, request: Request) {
  if (!mayEditMember(hub, member)) {
    throw data(null, { status: 404 });
  }
  const form = await checkedForm(hub, request);
  const name = String(form.get('name') ?? '');
  try {
    if (form.get('intent') === 'link') {
      await hub.profiles.setShortLink(
        member.handle,
        { name, url: String(form.get('url') ?? ''), listed: form.get('listed') !== 'false' },
        hub.viewer!.login,
      );
    } else if (form.get('intent') === 'unlink') {
      await hub.profiles.removeShortLink(member.handle, name, hub.viewer!.login);
    } else {
      throw data(null, { status: 400 });
    }
  } catch (error) {
    if (isRefused(error)) {
      return data({ ok: false, error: error.message }, { status: 400 });
    }
    throw error;
  }
  return { ok: true };
}

function locate(id: string) {
  const target = document.getElementById(id);
  if (target && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    target.animate(
      [
        { outline: '1px solid var(--accent)', outlineOffset: '12px' },
        { outline: '1px solid transparent', outlineOffset: '12px' },
      ],
      { duration: 1400, easing: 'ease-out' },
    );
  }
}

function drafted(member: Member, fields: Partial<ProfileFields>): Member {
  return {
    ...member,
    ...(fields.name && { name: fields.name }),
    ...('alias' in fields && { alias: fields.alias ?? null }),
    ...('headline' in fields && { headline: fields.headline ?? null }),
    ...('listed' in fields && { listed: fields.listed }),
    ...(fields.accent && { accent: fields.accent }),
    ...(fields.avatarUpload && { avatarUrl: uploadUrl(fields.avatarUpload, 'avatar') }),
    ...('coverUpload' in fields && {
      coverUrl: fields.coverUpload ? uploadUrl(fields.coverUpload, 'cover') : null,
    }),
  };
}

export function MemberPage({ data }: { data: ReturnType<typeof loadMember> }) {
  const hub = useHub();
  const kit = useEditKit();
  const { pathname } = useLocation();
  const pending = usePendingProfile(data.handle);
  const member = drafted(hub.memberByHandle(data.handle)!, pending.fields);
  const profile = {
    ...data.profile,
    bio: 'bio' in pending.fields ? (pending.fields.bio ?? null) : data.profile.bio,
    blocks: pending.blocks ?? data.profile.blocks,
  };
  const editor =
    kit && data.fields
      ? kit.profileEditor(data.handle, {
          fields: { ...data.fields, ...pending.fields },
          blocks: profile.blocks,
        })
      : null;
  const cover = member.coverUrl && <img className="member-cover" src={member.coverUrl} alt="" />;
  const avatar = <Avatar member={member} size="lg" />;
  const edit =
    kit &&
    editor &&
    kit.memberParts(
      editor,
      member,
      {
        slugs: new Set(hub.projects.map((project) => project.slug)),
        aliases: new Set(
          hub.members.flatMap((other) =>
            other.alias && other.handle !== member.handle ? [other.alias] : [],
          ),
        ),
      },
      pathname,
      cover,
      avatar,
    );
  const releases = hub.releasesOwnedBy(member);
  const live = hub.projectsOwnedBy(member).filter((project) => project.status === 'live').length;
  const posts = hub.postsBy(member).length;
  const projects = hub.projectsForMember(member).length + hub.epicsForMember(member).length;
  const rendered = useRenderedBlocks(member, profile, data.today);

  return (
    <Page
      rail={
        <>
          {rendered.length > 2 && (
            <Panel title="on this page">
              <ol className="page-index">
                {rendered.map(({ block }) => (
                  <li key={block.id}>
                    <a href={`#${block.id}`} onClick={() => locate(block.id)}>
                      {blockTitle(block)}
                    </a>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
          {releases.length > 0 && (
            <ChangelogPanel
              releases={releases.slice(0, RAIL_RELEASES + 2)}
              projectOf={(release) => hub.projectBySlug(release.project)}
            />
          )}
          {data.running.length > 0 && <RunningPanel running={data.running} />}
          <SubscribePanel
            scope={{ kind: 'member', handle: member.handle }}
            title={`follow ${member.name.split(' ')[0]}`}
          />
        </>
      }
    >
      <div className="profile member" style={accentStyle(member.accent)}>
        <PageHeader
          banner={edit ? edit.banner : cover}
          path={edit ? edit.path : member.path}
          lead={edit ? edit.lead : avatar}
          title={edit ? edit.title : member.name}
          subtitle={edit ? edit.subtitle : member.headline}
          facts={
            <>
              <Fact value={projects} label={plural(projects, 'project')} />
              {live > 0 && <Fact value={live} label="live" />}
              <Fact value={releases.length} label={plural(releases.length, 'release')} />
              {posts > 0 && (
                <Link to={`${member.path}/blog`}>
                  <Fact value={posts} label={plural(posts, 'post')} />
                </Link>
              )}
              {member.joined && <Fact label="on GitHub since" value={member.joined} />}
            </>
          }
        />
        <Blocks
          member={member}
          profile={profile}
          today={data.today}
          editor={editor}
          hidden={data.hidden}
        />
      </div>
      {edit && <PageTools>{edit.menu}</PageTools>}
    </Page>
  );
}

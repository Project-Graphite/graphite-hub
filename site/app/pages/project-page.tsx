import { Link, useLocation } from 'react-router';
import AuthorLink from '../components/AuthorLink';
import { accentStyle, Avatar, Button, Cover, Panel } from '../components/kit/basics';
import { ReadingBadge } from '../components/kit/live';
import { Fact, PageHeader } from '../components/kit/page';
import { ChangelogPanel, RunningPanel } from '../components/kit/panels';
import { PostCard, WritingStrip } from '../components/kit/posts';
import { WindowBar } from '../components/kit/projects';
import { ReleaseHistory } from '../components/kit/releases';
import { SubscribePanel } from '../components/kit/subscribe';
import ProjectTile from '../components/ProjectTile';
import Section from '../components/Section';
import { Page } from '../components/Shell';
import Status from '../components/Status';
import TagList from '../components/TagList';
import type { Hub } from '../context';
import { PageTools, SettingText, useEditKit, usePendingProject } from '../editing';
import type { ProjectFields } from '../editing/contract';
import { day, plural, shortTag } from '../format';
import { useHub, useRoot } from '../hub';
import { useView, useViews } from '../live';
import { changelogPath } from '../model';
import { STUDY } from '../presentation';
import { uploadUrl } from '../profile';
import { publicSettings, RAIL_RELEASES, TIMELINE_DAYS } from '../site';
import type { Deploy, Project } from '../types';

export function loadProject(
  { reads, directory, viewer, presence, projects, settings }: Hub,
  project: Project,
) {
  const owner = directory.members.find((member) => member.handle === project.owner);
  const stored = projects.read(project.slug);
  const record =
    viewer && (viewer.owner || viewer.login.toLowerCase() === owner?.github.toLowerCase())
      ? stored
      : undefined;
  return {
    page: 'project' as const,
    settings: publicSettings(settings, 'blog.project.'),
    reading: presence.reading(project.slug),
    showcase: stored?.showcase ?? null,
    fields: record
      ? ({
          name: record.name,
          summary: record.summary,
          tags: record.tags,
          status: record.status,
          listed: record.listed,
          pinOrder: record.pinOrder,
          showcase: record.showcase,
          owner: record.owner,
          authors: record.authors,
          coverUpload: record.coverUpload,
          accent: record.accent,
          layout: record.layout,
          feature: record.feature,
        } satisfies ProjectFields)
      : null,
    parent: project.parent ?? undefined,
    slug: project.slug,
    running: reads.running(directory).filter((running) => running.slug === project.slug),
    deploys: reads.deploys(project.slug, 8),
    today: new Date().toISOString().slice(0, 10),
  };
}

function groupDeploys(deploys: Deploy[]) {
  return deploys.reduce<(Deploy & { count: number })[]>((rows, deploy) => {
    const last = rows.at(-1);
    if (last && last.tag === deploy.tag && last.ok === deploy.ok) {
      last.count += 1;
    } else {
      rows.push({ ...deploy, count: 1 });
    }
    return rows;
  }, []);
}

function drafted(project: Project, fields: Partial<ProjectFields>): Project {
  const { coverUpload, feature, ...direct } = fields;
  return {
    ...project,
    ...direct,
    ...('pinOrder' in fields && { pinned: fields.pinOrder !== null }),
    ...('coverUpload' in fields && {
      coverUrl: coverUpload ? uploadUrl(coverUpload, 'cover') : null,
    }),
    ...(feature && {
      feature: {
        note: feature.note,
        screenshotUrl: feature.screenshot ? uploadUrl(feature.screenshot, 'screenshot') : null,
        posts: feature.posts,
      },
    }),
  };
}

export function ProjectPage({ data: loaderData }: { data: ReturnType<typeof loadProject> }) {
  const hub = useHub();
  const root = useRoot()!;
  const kit = useEditKit();
  const { pathname } = useLocation();
  const pending = usePendingProject(loaderData.slug);
  const { childProjects, memberByHandle, memberByGithub, projectByRoute, projectBySlug } = hub;
  const project = drafted(projectByRoute(loaderData.parent, loaderData.slug)!, pending);
  const owner = memberByHandle(project.owner);
  const showcase = 'showcase' in pending ? (pending.showcase ?? null) : loaderData.showcase;
  const edit =
    kit && loaderData.fields
      ? kit.projectParts(
          kit.projectEditor(project.slug, { ...loaderData.fields, ...pending }),
          project,
          {
            owner,
            showcase,
            members: hub.members,
            posts: hub.posts,
            admin: Boolean(root.viewer?.owner),
            pathname,
            nextPin: Math.max(-1, ...hub.projects.map((other) => other.pinOrder ?? -1)) + 1,
          },
        )
      : null;
  const parent = project.parent ? projectBySlug(project.parent) : undefined;
  const children = childProjects(project.slug);
  const releases = hub.releasesForProject(project);
  const authors = project.authors.flatMap((login) => memberByGithub(login) ?? []);
  const accent = project.accent ?? owner?.accent ?? '';
  const deploys = groupDeploys(loaderData.deploys);
  const linked = project.feature.posts.flatMap((id) => hub.postById(id) ?? []);
  const writing = hub.postsAbout(project);
  const views = useViews(root.views)('project', project.slug);
  useView('project', project.slug);
  const art = (
    <Cover name={project.name} seed={project.slug} accent={accent} image={project.coverUrl} />
  );
  const cover = project.coverUrl && <img className="member-cover" src={project.coverUrl} alt="" />;
  const screenshot = project.feature.screenshotUrl && (
    <img src={project.feature.screenshotUrl} alt="" loading="lazy" />
  );

  return (
    <Page
      rail={
        <>
          {loaderData.running.length > 0 && <RunningPanel running={loaderData.running} />}
          <ChangelogPanel
            releases={releases.slice(0, RAIL_RELEASES + 1)}
            projectOf={(release) => projectBySlug(release.project)}
          />
          <SubscribePanel
            scope={{ kind: 'project', slug: project.slug }}
            title={`follow ${project.name}`}
          />
          {(authors.length > 0 || edit?.builders) && (
            <Panel title="built by">
              <div className="panel-list">
                {authors.map((author) => (
                  <Link key={author.handle} to={author.path}>
                    <Avatar member={author} size="md" />
                    <span>
                      <strong>{author.name}</strong>
                      <span className="headline">{author.headline ?? `@${author.github}`}</span>
                    </span>
                  </Link>
                ))}
              </div>
              {edit?.builders}
            </Panel>
          )}
        </>
      }
    >
      <div className="profile" style={accentStyle(accent)}>
        <PageHeader
          banner={
            project.layout === 'window' ? (
              <div className="window">
                <WindowBar project={project} />
                {edit ? edit.cover(art) : art}
              </div>
            ) : edit ? (
              edit.cover(cover, 'cover-edit')
            ) : (
              cover
            )
          }
          path={
            <>
              /
              {parent && (
                <>
                  <Link to={parent.path} className="crumb">
                    {parent.slug}
                  </Link>
                  /
                </>
              )}
              {project.slug}
            </>
          }
          title={edit ? edit.title : project.name}
          aside={
            <>
              {edit ? edit.status : <Status status={project.status} />}
              <ReadingBadge id={project.slug} initial={loaderData.reading} />
            </>
          }
          actions={
            <>
              {project.url && <Button to={project.url}>visit ↗</Button>}
              <Button to={project.repoUrl}>source ↗</Button>
            </>
          }
          facts={
            <>
              {releases[0] && <Fact label="latest" value={`v${releases[0].version}`} />}
              <Fact value={releases.length} label={plural(releases.length, 'release')} />
              {releases[0] && <Fact label="released" value={day(releases[0].date)} />}
              {views > 0 && <Fact value={views} label={plural(views, 'view')} />}
            </>
          }
        >
          {edit ? edit.summary : <p className="lede">{project.summary}</p>}
          {edit ? edit.tags : <TagList tags={project.tags} className="project-tags" />}
        </PageHeader>

        {(edit || project.feature.note || screenshot || linked.length > 0) && (
          <Section label="feature">
            <div className="feature">
              {edit ? edit.shot(screenshot) : screenshot}
              {edit
                ? edit.note
                : project.feature.note && <p className="prose-block">{project.feature.note}</p>}
              {linked.length > 0 && (
                <div className="linked">
                  {linked.map((post) => (
                    <PostCard key={post.id} post={post} compact />
                  ))}
                </div>
              )}
              {edit?.links}
            </div>
          </Section>
        )}

        {writing.length > 0 && (
          <Section
            label={<SettingText setting="blog.project.title" />}
            action={
              <Link to={`/blog?project=${project.slug}`} className="rule-link mono-sm">
                {writing.length} {plural(writing.length, 'post')}
              </Link>
            }
          >
            <WritingStrip posts={writing} label={`posts about ${project.name}`} />
          </Section>
        )}

        {releases.length > 0 && (
          <Section
            label="releases"
            action={
              <Link to={changelogPath(project)} className="rule-link mono-sm">
                changelog
              </Link>
            }
          >
            <ReleaseHistory
              releases={releases}
              projectOf={(release) => projectBySlug(release.project)}
              accentOf={() => accent || 'var(--color-muted)'}
              today={loaderData.today}
              days={TIMELINE_DAYS}
              showProject={children.length > 0}
            />
          </Section>
        )}

        {deploys.length > 0 && (
          <Section
            label="deploys"
            action={
              loaderData.running[0] && (
                <span className="week" aria-hidden="true">
                  {loaderData.running[0].week.map((state, index) => (
                    <i key={index} className={state === 'none' ? '' : state} />
                  ))}
                </span>
              )
            }
          >
            <ol className="deploys">
              {deploys.map((deploy) => (
                <li key={deploy.at}>
                  <span className="tag">sha-{shortTag(deploy.tag)}</span>
                  {deploy === deploys.find(({ ok }) => ok) ? (
                    <Status status="live" />
                  ) : (
                    <span className="outcome">{deploy.ok ? 'deployed' : 'failed'}</span>
                  )}
                  <span className="when">{day(deploy.at)}</span>
                  <span className="meta">
                    {Math.round(deploy.durationMs / 1000)} s
                    {deploy.healthStatus && (
                      <span title={`health ${deploy.healthStatus}`}>
                        {deploy.healthStatus < 500 ? ' · healthy' : ' · unhealthy'}
                      </span>
                    )}
                    {deploy.count > 1 && (
                      <>
                        {' '}
                        <span className="tag">×{deploy.count}</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        )}

        {(showcase || edit) && (
          <Section label="case study" action={edit?.studyAction}>
            {showcase ? (
              <div className="study">
                {STUDY.map((part) => (
                  <div key={part}>
                    <h3>{part}</h3>
                    {edit?.study ? edit.study[part] : <p>{showcase[part]}</p>}
                  </div>
                ))}
              </div>
            ) : (
              edit?.seed
            )}
          </Section>
        )}

        {children.length > 0 && (
          <Section label="projects">
            <div className="nodes">
              {children.map((child) => (
                <ProjectTile key={child.path} project={child} />
              ))}
            </div>
          </Section>
        )}

        <Section label="details">
          <dl className="details">
            <div>
              <dt>maintained by</dt>
              <dd>
                {edit?.maintainer ||
                  (owner ? <Link to={owner.path}>{owner.name}</Link> : project.owner)}
              </dd>
            </div>
            {project.url && (
              <div>
                <dt>running at</dt>
                <dd>
                  <a href={project.url}>{project.url.replace('https://', '')} ↗</a>
                </dd>
              </div>
            )}
            <div>
              <dt>source</dt>
              <dd>
                <a href={project.repoUrl}>{project.repo} ↗</a>
              </dd>
            </div>
            {parent && (
              <div>
                <dt>part of</dt>
                <dd>
                  <Link to={parent.path}>{parent.name}</Link>
                </dd>
              </div>
            )}
          </dl>
        </Section>

        {showcase && (
          <Section label="contributions">
            <div className="contributions">
              {showcase.contributions.map((contribution, index) => (
                <article key={contribution.github}>
                  <h3>
                    <AuthorLink github={contribution.github} className="contributor" />
                  </h3>
                  {edit ? edit.contribution(index) : <p>{contribution.summary}</p>}
                </article>
              ))}
            </div>
          </Section>
        )}
      </div>
      {edit && <PageTools>{edit.menu}</PageTools>}
    </Page>
  );
}

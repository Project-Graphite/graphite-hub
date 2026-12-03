import type { ReactNode } from 'react';
import type { Route } from './+types/home';
import { Band, Button } from '../components/kit/basics';
import { Console, Counter, COUNTER_LABEL, ReleaseTimeline, Ticker } from '../components/kit/live';
import { Orbit, People } from '../components/kit/members';
import {
  ChangelogPanel,
  MembersPanel,
  MessagesPanel,
  RunningPanel,
} from '../components/kit/panels';
import { WritingStrip } from '../components/kit/posts';
import { AccentCard, Window } from '../components/kit/projects';
import { Page } from '../components/Shell';
import { hubContext } from '../context';
import { SettingOrder, SettingText, useEditKit, usePendingProjects, useSettings } from '../editing';
import { modelFrom, useHub, useRoot } from '../hub';
import { Mark } from '../motion/canvases';
import { CONSOLE_LINES, publicSettings, RAIL_RELEASES, TIMELINE_DAYS, visible } from '../site';
import { topicsFor } from '../topics';
import type { Counts } from '../types';

export const handle = topicsFor('home');

export function loader({ context }: Route.LoaderArgs) {
  const { directory, reads, messages, settings } = context.get(hubContext);
  const running = reads.running(directory);
  return {
    settings: publicSettings(settings, 'home.'),
    running,
    counts: reads.counts(modelFrom(context), running),
    lines: reads.consoleLines(CONSOLE_LINES),
    ticker: reads.ticker(8),
    today: new Date().toISOString().slice(0, 10),
    messages: messages.wall(5),
  };
}

const PANEL_LABEL = {
  members: 'Members',
  messages: 'The wall',
  console: 'Console',
  changelog: 'Changelog',
  running: 'Running now',
};

export default function Home({ loaderData }: Route.ComponentProps) {
  const { running, counts, lines, ticker, today, messages } = loaderData;
  const settings = useSettings();
  const kit = useEditKit();
  const editing = kit !== null;
  const owner = useRoot()?.viewer?.owner;
  const hub = useHub();
  const ownerOf = (owner: string) => hub.memberByHandle(owner);
  const projectsOf = (member: (typeof hub.members)[number]) =>
    hub.projectsForMember(member).length + hub.epicsForMember(member).length;
  const drafts = usePendingProjects();
  const newest = hub.rootProjects
    .map((project) =>
      drafts[project.slug] && 'pinOrder' in drafts[project.slug]
        ? { ...project, pinOrder: drafts[project.slug].pinOrder as number | null }
        : project,
    )
    .sort(
      (a, b) =>
        hub.lastPublishedOn(b).localeCompare(hub.lastPublishedOn(a)) ||
        a.name.localeCompare(b.name),
    );
  const pinned = newest
    .filter((project) => project.pinOrder !== null)
    .sort((a, b) => a.pinOrder! - b.pinOrder!)
    .slice(0, 6);
  const featured = pinned.length > 0 ? pinned : newest.slice(0, 3);
  const more = [...newest.filter((project) => !featured.includes(project)), ...hub.epics].slice(
    0,
    6,
  );
  const shownSections = visible(settings['home.sections']);
  const recent = hub.releases.filter(
    (release) => Date.parse(release.date) >= Date.parse(today) - TIMELINE_DAYS * 86_400_000,
  ).length;
  const timeline = (
    <ReleaseTimeline
      releases={hub.releases}
      accentOf={(release) =>
        ownerOf(hub.projectBySlug(release.project)?.owner ?? '')?.accent ?? 'var(--color-muted)'
      }
      nameOf={(release) => hub.projectBySlug(release.project)?.name ?? release.project}
      today={today}
      days={TIMELINE_DAYS}
    />
  );

  const sections: Record<string, ReactNode> = {
    hero: (
      <section className="hero">
        <div>
          <SettingText as="p" className="mono-sm mb-4 text-faint" setting="home.hero.eyebrow" />
          <h1>
            <SettingText setting="home.hero.headline" />
          </h1>
          <SettingText as="p" className="lede" setting="home.hero.paragraph" />
          <div className="actions">
            {editing ? (
              <span className="btn primary">
                <SettingText setting="home.hero.primary" />
              </span>
            ) : (
              <Button to="/projects" primary arrow>
                {settings['home.hero.primary']}
              </Button>
            )}
            <Button to="https://github.com/project-graphite">github ↗</Button>
          </div>
          <div className="counters">
            <SettingOrder
              setting="home.counters"
              layout="inline"
              labels={COUNTER_LABEL}
              render={(id) => (
                <Counter
                  value={counts[id as keyof Counts]}
                  label={COUNTER_LABEL[id as keyof Counts]}
                />
              )}
            />
          </div>
        </div>
        <div className="mark">
          <Mark />
        </div>
      </section>
    ),
    ticker: (
      <div className="pulse">
        <div className="row">
          <Ticker lines={ticker} />
          {shownSections.includes('timeline') && (
            <span className="window-count">
              <b>{recent}</b> releases · {TIMELINE_DAYS} days
            </span>
          )}
        </div>
        {shownSections.includes('timeline') && timeline}
      </div>
    ),
    timeline: shownSections.includes('ticker')
      ? editing && (
          <p className="arrange-empty">
            The release timeline sits inside the activity line while both are shown.
          </p>
        )
      : timeline,
    featured: featured.length > 0 && (
      <Band
        title={<SettingText setting="home.featured.title" />}
        description={<SettingText as="p" setting="home.featured.description" />}
        more={{ to: '/projects', label: 'explore all projects' }}
      >
        <div className="band-grid">
          {kit && owner && pinned.length > 0 ? (
            <kit.Arrange
              label="Featured projects"
              layout="inline"
              inert
              items={pinned.map((project) => ({
                id: project.slug,
                label: project.name,
                node: <Window project={project} owner={ownerOf(project.owner)} />,
              }))}
              move={(ids, what) =>
                kit.movePinned(
                  ids,
                  Object.fromEntries(pinned.map((project) => [project.slug, project.pinOrder!])),
                  what,
                )
              }
              remove={(slug, what) =>
                kit.saveProject(
                  slug,
                  { pinOrder: pinned.find((project) => project.slug === slug)!.pinOrder },
                  { pinOrder: null },
                  what,
                )
              }
            />
          ) : (
            featured.map((project) => (
              <Window key={project.slug} project={project} owner={ownerOf(project.owner)} />
            ))
          )}
        </div>
        {editing && owner && pinned.length === 0 && (
          <p className="edit-invite">
            Nothing is featured, so the three newest show. Feature a project from its own page,
            under “this page”.
          </p>
        )}
      </Band>
    ),
    members: (
      <Band
        title={<SettingText setting="home.members.title" />}
        description={<SettingText as="p" setting="home.members.description" />}
      >
        <div className="split">
          <People members={hub.members} projectsOf={projectsOf} />
          <Orbit members={hub.members} count={counts.live} label="live right now" />
        </div>
      </Band>
    ),
    writing: hub.posts.length > 0 && (
      <Band
        title={<SettingText setting="home.writing.title" />}
        more={{ to: '/blog', label: 'all the writing' }}
      >
        <WritingStrip posts={hub.posts.slice(0, 7)} />
      </Band>
    ),
    more: more.length > 0 && (
      <Band title={<SettingText setting="home.more.title" />}>
        <div className="band-grid">
          {more.map((project) => (
            <AccentCard key={project.slug} project={project} owner={ownerOf(project.owner)} />
          ))}
        </div>
      </Band>
    ),
  };

  const panels: Record<string, ReactNode> = {
    members: <MembersPanel members={hub.members} projectsOf={projectsOf} />,
    running: <RunningPanel running={running} />,
    console: (
      <Console initial={lines} limit={CONSOLE_LINES} link={{ to: '/status', label: 'status' }} />
    ),
    changelog: (
      <ChangelogPanel
        releases={hub.releases.slice(0, RAIL_RELEASES)}
        projectOf={(release) => hub.projectBySlug(release.project)}
      />
    ),
    messages: <MessagesPanel messages={messages} />,
  };

  return (
    <Page
      rail={
        (editing || visible(settings['home.rail']).length > 0) && (
          <SettingOrder
            setting="home.rail"
            layout="block"
            labels={PANEL_LABEL}
            render={(id) => <div>{panels[id]}</div>}
          />
        )
      }
    >
      <SettingOrder
        setting="home.sections"
        layout="block"
        labels={{
          hero: 'Hero',
          ticker: 'Activity line',
          timeline: 'Release timeline',
          featured: settings['home.featured.title'],
          members: settings['home.members.title'],
          writing: settings['home.writing.title'],
          more: settings['home.more.title'],
        }}
        render={(id) => sections[id] && <div>{sections[id]}</div>}
      />
    </Page>
  );
}

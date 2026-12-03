import { Link } from 'react-router';
import { day, plural, shortTag } from '../../format';
import { useOnline } from '../../live';
import { changelogPath, releaseLine } from '../../model';
import type { Member, Message, Project, Release, Running } from '../../types';
import Status from '../Status';
import { Avatar, Panel } from './basics';

export function ProjectCount({ count }: { count: number }) {
  return (
    <span className="count" aria-label={`${count} ${plural(count, 'project')}`}>
      {count}
    </span>
  );
}

export function MembersPanel({
  members,
  projectsOf,
}: {
  members: Member[];
  projectsOf: (member: Member) => number;
}) {
  const online = useOnline();
  return (
    <Panel title="members" link={{ to: '/members', label: 'view all' }}>
      <div className="panel-list">
        {members.map((member) => (
          <Link key={member.handle} to={member.path}>
            <Avatar member={member} size="md" online={online.has(member.handle)} />
            <span>
              <strong>{member.name}</strong>
              <span className="headline">{member.headline ?? `@${member.github}`}</span>
            </span>
            <ProjectCount count={projectsOf(member)} />
          </Link>
        ))}
      </div>
    </Panel>
  );
}

export function RunningPanel({ running }: { running: Running[] }) {
  return (
    <Panel title="running now" link={{ to: '/status', label: 'status' }}>
      <div className="running">
        {running.map((project) => (
          <div key={project.slug} className="row">
            <Link to={project.path} className="font-semibold hover:underline">
              {project.name}
            </Link>
            <Status status="live" />
            <span className="meta">
              {project.deploy && `sha-${shortTag(project.deploy.tag)} · ${day(project.deploy.at)}`}
              <span className="week">
                {project.week.map((state, index) => (
                  <i
                    key={index}
                    className={state === 'none' ? '' : state}
                    style={{ animationDelay: `${index * 60}ms` }}
                  />
                ))}
              </span>
            </span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function ChangelogPanel({
  releases,
  projectOf,
}: {
  releases: Release[];
  projectOf: (release: Release) => Project | undefined;
}) {
  return (
    <Panel title="changelog" link={{ to: '/changelog', label: 'full log' }}>
      <ol className="releases">
        {releases.map((release) => {
          const project = projectOf(release);
          const line = releaseLine(release, project?.name ?? release.project);
          return (
            <li key={release.id}>
              <Link to={project ? `${changelogPath(project)}#${release.id}` : '/changelog'}>
                <span className="project">{project?.name ?? release.project}</span>
                <span className="version">
                  <strong>v{release.version}</strong>
                  <time dateTime={release.date}>{day(release.date)}</time>
                </span>
                {line && <span className="line">{line}</span>}
              </Link>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

export function MessagesPanel({ messages }: { messages: Message[] }) {
  return (
    <Panel title="the wall" link={{ to: '/messages', label: 'all messages' }}>
      <ol className="wall">
        {messages.length === 0 && <li className="mono-sm text-faint">nothing on the wall yet</li>}
        {messages.map((message) => (
          <li key={message.id}>
            <span className="who">
              <span>{message.name ?? 'someone'}</span>
              <time dateTime={message.at}>{day(message.at)}</time>
            </span>
            <span className="what">{message.body}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

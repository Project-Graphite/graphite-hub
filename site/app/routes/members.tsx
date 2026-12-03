import { useCallback, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import type { Route } from './+types/members';
import { accentStyle, Avatar, Band } from '../components/kit/basics';
import { Fact, loadRail, PageHeader, StandardRail } from '../components/kit/page';
import { Page } from '../components/Shell';
import TagList from '../components/TagList';
import { hubContext } from '../context';
import { plural } from '../format';
import { useHub } from '../hub';
import { useOnline } from '../live';
import { useSpotlight, useTilt } from '../motion/motion';
import { topicsFor } from '../topics';
import type { Member } from '../types';

export const handle = topicsFor('members');

export function loader({ context }: Route.LoaderArgs) {
  const hub = context.get(hubContext);
  return {
    ...loadRail(hub),
    details: Object.fromEntries(
      hub.directory.members.map(({ handle }) => {
        const { bio, blocks } = hub.profiles.read(handle);
        return [
          handle,
          {
            bio,
            stack: blocks
              .flatMap((block) => (block.type === 'stack' ? block.groups : []))
              .flatMap((group) => group.items)
              .slice(0, 8),
            links: blocks.flatMap((block) => (block.type === 'links' ? block.links : [])),
          },
        ];
      }),
    ),
  };
}

function Card({
  member,
  projects,
  releases,
  index,
  online,
  detail,
}: {
  member: Member;
  detail: Route.ComponentProps['loaderData']['details'][string];
  projects: number;
  releases: number;
  index: number;
  online: boolean;
}) {
  const tilt = useTilt<HTMLElement>();
  const spot = useSpotlight<HTMLElement>();
  const pointer = useCallback(
    (element: HTMLElement | null) => {
      tilt(element);
      spot(element);
    },
    [tilt, spot],
  );
  const github = `https://github.com/${member.github}`;
  return (
    <article
      ref={pointer}
      className="member spot tilt"
      style={{ ...accentStyle(member.accent), '--i': index } as CSSProperties}
    >
      <div className="sky">
        {member.coverUrl && <img src={member.coverUrl} alt="" loading="lazy" />}
      </div>
      <Link to={member.path} className="face" tabIndex={-1} aria-hidden="true">
        <Avatar member={member} size="lg" online={online} />
      </Link>
      <div className="body">
        <h3>
          <Link to={member.path}>{member.name}</Link>
        </h3>
        <p className="headline">{member.headline ?? `@${member.github}`}</p>
        {detail.bio && <p className="bio">{detail.bio}</p>}
        <div className="facts">
          <span>
            <b>{projects}</b> {plural(projects, 'project')}
          </span>
          <span>
            <b>{releases}</b> {plural(releases, 'release')}
          </span>
          {member.followers !== null && (
            <span>
              <b>{member.followers}</b> {plural(member.followers, 'follower')}
            </span>
          )}
          {member.joined && (
            <span>
              since <b>{member.joined}</b>
            </span>
          )}
        </div>
        {detail.stack.length > 0 && <TagList tags={detail.stack} />}
        <div className="links">
          {!detail.links.some(({ url }) => url.toLowerCase() === github.toLowerCase()) && (
            <a href={github} className="rule-link">
              github
            </a>
          )}
          {detail.links.map((link) => (
            <a key={link.url} href={link.url} className="rule-link">
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </article>
  );
}

export default function Members({ loaderData }: Route.ComponentProps) {
  const hub = useHub();
  const [column, setColumn] = useState<string | null>(null);
  const creditsOf = (member: Member) => [
    ...hub.projectsForMember(member),
    ...hub.epicsForMember(member),
  ];
  const releasesOf = (member: Member) =>
    new Set(
      creditsOf(member).flatMap((project) => hub.releasesForProject(project).map((r) => r.id)),
    ).size;
  const credited = hub.projects.filter((project) =>
    hub.members.some((member) => hub.isCredited(project, member)),
  );
  const online = useOnline();
  return (
    <Page rail={<StandardRail {...loaderData} />}>
      <PageHeader
        path="/members"
        title="Members"
        facts={
          <>
            <Fact value={hub.members.length} label={plural(hub.members.length, 'member')} />
            <Fact
              value={hub.rootProjects.length}
              label={plural(hub.rootProjects.length, 'project')}
            />
            <Fact value={hub.epics.length} label={plural(hub.epics.length, 'epic')} />
            <Fact value={hub.releases.length} label={plural(hub.releases.length, 'release')} />
          </>
        }
      />
      <section className="band dir">
        <div className="roster">
          {hub.members.map((member, index) => (
            <Card
              key={member.handle}
              member={member}
              projects={creditsOf(member).length}
              releases={releasesOf(member)}
              index={index}
              online={online.has(member.handle)}
              detail={loaderData.details[member.handle]}
            />
          ))}
        </div>
      </section>
      <Band title="Who built what">
        <div className="credits" onPointerLeave={() => setColumn(null)}>
          <table>
            <thead>
              <tr>
                <th />
                {hub.members.map((member) => (
                  <th
                    key={member.handle}
                    scope="col"
                    data-lit={column === member.handle || undefined}
                    onPointerEnter={() => setColumn(member.handle)}
                  >
                    <Link to={member.path}>
                      <Avatar member={member} size="xs" />
                      {member.name.split(' ')[0]}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {credited.map((project) => (
                <tr key={project.path}>
                  <th scope="row">
                    <Link to={project.path}>{project.name}</Link>
                  </th>
                  {hub.members.map((member) => (
                    <td
                      key={member.handle}
                      data-lit={column === member.handle || undefined}
                      onPointerEnter={() => setColumn(member.handle)}
                    >
                      {hub.isCredited(project, member) ? (
                        <Link
                          to={project.path}
                          className="dot"
                          style={accentStyle(member.accent)}
                          aria-label={`${member.name} · ${project.name}`}
                        />
                      ) : (
                        <i />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Band>
    </Page>
  );
}

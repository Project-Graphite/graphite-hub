import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { day } from '../format';
import { useHub } from '../hub';
import { changelogPath, compareUrl, hasNotes, releaseTitle } from '../model';
import { useSpotlight } from '../motion/motion';
import type { Release, ReleaseGroup } from '../types';
import { accentStyle } from './kit/basics';
import { CHANGE_COLOR, ChangeMix } from './kit/releases';

interface Props {
  release: Release;
  groups: ReleaseGroup[];
  showProject: boolean;
}

export default function ReleaseCard({ release, groups, showProject }: Props) {
  const { memberByHandle, projectBySlug } = useHub();
  const spot = useSpotlight<HTMLElement>();
  const project = projectBySlug(release.project)!;
  const epic = project.parent ? projectBySlug(project.parent) : undefined;
  const owner = memberByHandle(project.owner);
  const title = releaseTitle(release, project.name);
  const projectLine = showProject && (
    <span className="project">
      {epic && (
        <>
          <Link to={changelogPath(epic)}>{epic.name}</Link>
          <span> / </span>
        </>
      )}
      <Link to={changelogPath(project)}>{project.name}</Link>
    </span>
  );
  const heading = (
    <>
      <a href={`#${release.id}`}>v{release.version}</a>
      {title && <span className="title">{title}</span>}
    </>
  );
  const compare = (
    <a href={compareUrl(project, release)} className="rule-link">
      {release.previous ? 'compare' : 'commits'} ↗
    </a>
  );

  if (!hasNotes(release)) {
    return (
      <li>
        <article
          ref={spot}
          id={release.id}
          className="log-entry compact spot"
          style={accentStyle(project.accent ?? owner?.accent)}
        >
          <header className="head">
            <h3>
              {projectLine}
              {heading}
            </h3>
            <span className="when">
              <time dateTime={release.date}>{day(release.date)}</time>
              {compare}
            </span>
          </header>
        </article>
      </li>
    );
  }

  return (
    <li>
      <article
        ref={spot}
        id={release.id}
        className="log-entry spot"
        style={accentStyle(project.accent ?? owner?.accent)}
      >
        <header className="head">
          <div>
            {projectLine}
            <h3>{heading}</h3>
          </div>
          <time dateTime={release.date} className="when">
            {day(release.date)}
          </time>
        </header>
        <ChangeMix release={release} />
        {release.summary?.split(/\n\s*\n/).map((paragraph, index) => (
          <p key={index} className="summary">
            {paragraph}
          </p>
        ))}
        {groups.map((group) => (
          <section key={group.type} className="group">
            <h4>
              <i style={{ '--c': CHANGE_COLOR[group.type] } as CSSProperties} />
              {group.type}
            </h4>
            <ul>
              {group.changes.map((change, index) => (
                <li key={index}>
                  {change.text}
                  <span className="meta">
                    {change.commit && (
                      <a href={`${project.repoUrl}/commit/${change.commit}`}>{change.commit}</a>
                    )}
                    {change.pr && (
                      <>
                        {change.commit && ' · '}
                        <a href={`${project.repoUrl}/pull/${change.pr}`}>#{change.pr}</a>
                      </>
                    )}
                    {change.author && ` · ${change.author}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <footer className="foot">
          <span>
            owned by {owner ? <Link to={changelogPath(owner)}>{owner.name}</Link> : project.owner}
          </span>
          <span className="links">
            {compare}
            <Link to={project.path} className="rule-link">
              project
            </Link>
          </span>
        </footer>
      </article>
    </li>
  );
}

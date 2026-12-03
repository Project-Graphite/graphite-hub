import type { Directory, Member, Project, ProjectStatus, Release } from './types';

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  live: 'live',
  wip: 'in progress',
  archived: 'archived',
  'source-only': 'source only',
};

export function changelogPath(entry: Project | Member) {
  if ('handle' in entry) {
    return `/changelog/members/${entry.handle}`;
  }
  if (entry.parent) {
    return `/changelog/epics/${entry.parent}/${entry.slug}`;
  }
  return `/changelog/${entry.kind === 'epic' ? 'epics' : 'projects'}/${entry.slug}`;
}

export function compareUrl(project: Project, release: Release) {
  if (!release.tag) {
    return `${project.repoUrl}/commits`;
  }
  return release.previous
    ? `${project.repoUrl}/compare/${release.previous}...${release.tag}`
    : `${project.repoUrl}/commits/${release.tag}`;
}

export function releaseTitle(release: Release, projectName: string) {
  const title = release.title?.trim();
  if (!title) {
    return null;
  }
  const echo = title
    .toLowerCase()
    .replace(projectName.toLowerCase(), '')
    .replace(/^[\s:·—-]*v?/, '')
    .trim();
  return echo === release.version ? null : title;
}

export const NO_NOTES = 'No user-facing changes.';

export function hasNotes(release: Release) {
  return release.summary !== NO_NOTES;
}

export function releaseLine(release: Release, projectName: string) {
  return (
    releaseTitle(release, projectName) ??
    (hasNotes(release) ? (release.summary ?? release.firstChange) : null)
  );
}

export function publicDirectory(directory: Directory): Directory {
  const members = directory.members.filter((member) => member.listed);
  return {
    ...directory,
    members,
    posts: directory.posts.filter((post) =>
      members.some((member) => member.handle === post.author),
    ),
  };
}

export function createModel({ members, projects, releases, posts }: Directory) {
  const rootProjects = projects.filter((project) => project.kind === 'project' && !project.parent);
  const epics = projects.filter((project) => project.kind === 'epic');

  const memberByHandle = (handle: string): Member | undefined =>
    members.find((member) => member.handle.toLowerCase() === handle.toLowerCase());

  const memberByGithub = (github: string): Member | undefined =>
    members.find((member) => member.github.toLowerCase() === github.toLowerCase());

  const projectBySlug = (slug: string): Project | undefined =>
    projects.find((project) => project.slug === slug);

  const projectByRoute = (parent: string | undefined, slug: string): Project | undefined =>
    projects.find((project) => project.parent === (parent ?? null) && project.slug === slug);

  const childProjects = (parent: string): Project[] =>
    projects.filter((project) => project.parent === parent);

  const isCredited = (project: Project, member: Member) =>
    project.owner === member.handle ||
    project.authors.some((author) => author.toLowerCase() === member.github.toLowerCase());

  const releasesForProject = (project: Project): Release[] => {
    const slugs = new Set([
      project.slug,
      ...childProjects(project.slug).map((child) => child.slug),
    ]);
    return releases.filter((release) => slugs.has(release.project));
  };

  const projectsOwnedBy = (member: Member): Project[] =>
    projects.filter((project) => project.owner === member.handle);

  return {
    members: members.filter((member) => member.listed),
    projects,
    releases,
    posts,
    postById: (id: string) => posts.find((post) => post.id === id),
    postsBy: (member: Member) => posts.filter((post) => post.author === member.handle),
    postsAbout: (project: Project) => posts.filter((post) => post.project === project.slug),
    rootProjects,
    epics,
    memberByHandle,
    memberByGithub,
    isCredited,
    resolve: (path: string): { project?: Project; member?: Member } => {
      const project = projects.find((entry) => entry.path === path);
      const member = project ? undefined : members.find((entry) => entry.path === path);
      if (project || member) {
        return { project, member };
      }
      const [alias, slug, extra] = path.split('/').filter(Boolean);
      const scoped = members.find((entry) => entry.alias !== null && entry.alias === alias);
      const owned = slug && !extra ? projectByRoute(undefined, slug) : undefined;
      return scoped && owned && isCredited(owned, scoped) ? { project: owned } : {};
    },
    changelogOf: (path: string): Project | Member | undefined => {
      const [root, section, slug, childSlug] = path.split('/').filter(Boolean);
      if (root !== 'changelog' || !slug) {
        return undefined;
      }
      if (section === 'members') {
        return childSlug ? undefined : memberByHandle(slug);
      }
      return section === 'projects' || section === 'epics'
        ? projectByRoute(childSlug ? slug : undefined, childSlug ?? slug)
        : undefined;
    },
    projectBySlug,
    projectByRoute,
    childProjects,
    releasesForProject,
    projectsOwnedBy,
    projectsForMember: (member: Member) =>
      rootProjects.filter((project) => isCredited(project, member)),
    epicsForMember: (member: Member) =>
      epics.filter(
        (epic) =>
          isCredited(epic, member) ||
          childProjects(epic.slug).some((project) => isCredited(project, member)),
      ),
    contributionForMember: (project: Project, member: Member) =>
      project.showcase?.contributions.find(
        (contribution) => contribution.github.toLowerCase() === member.github.toLowerCase(),
      ),
    lastPublishedOn: (project: Project) => releasesForProject(project)[0]?.date ?? '',
    releasesOwnedBy: (member: Member) => {
      const slugs = new Set(projectsOwnedBy(member).map((project) => project.slug));
      return releases.filter((release) => slugs.has(release.project));
    },
  };
}

export type Model = ReturnType<typeof createModel>;

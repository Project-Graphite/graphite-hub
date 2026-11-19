import { STATUS_LABEL, type Model } from './model.ts';
import { ACCENTS } from './settings.ts';

export interface ShareCard {
  label: string;
  title: string;
  subtitle: string;
  accent: string;
}

const FIXED: Record<string, { label: string; title: string }> = {
  '/members': { label: 'members', title: 'The members of Project Graphite' },
  '/projects': { label: 'projects', title: 'Every project, with its own repository' },
  '/epics': { label: 'epics', title: 'Multi-project efforts' },
  '/changelog': { label: 'changelog', title: 'What changed, version by version' },
  '/status': { label: 'status', title: 'What is running right now' },
  '/messages': { label: 'messages', title: 'Leave a message for the members' },
  '/blog': { label: 'blog', title: 'Writing by the members' },
  '/subscribe': { label: 'subscribe', title: 'New writing, by email' },
  '/search': { label: 'search', title: 'Members, projects, posts and releases' },
  '/privacy': { label: 'privacy', title: 'What this site keeps' },
};

export function shareCard(model: Model, path: string, headline: string): ShareCard | undefined {
  const fixed = FIXED[path];
  if (path === '/') {
    return {
      label: 'project-graphite.com',
      title: headline,
      subtitle: `${model.members.length} members · ${model.rootProjects.length} projects`,
      accent: ACCENTS[0],
    };
  }
  if (fixed) {
    return { ...fixed, subtitle: 'project-graphite.com', accent: ACCENTS[0] };
  }
  const post = model.posts.find((entry) => entry.path === path);
  if (post) {
    const writer = model.memberByHandle(post.author);
    return {
      label: writer ? `${writer.name} · ${post.readingMinutes} min read` : 'post',
      title: post.title,
      subtitle: post.summary || 'project-graphite.com',
      accent: writer?.accent ?? ACCENTS[0],
    };
  }
  const logged = model.changelogOf(path);
  if (logged) {
    const releases =
      'handle' in logged ? model.releasesOwnedBy(logged) : model.releasesForProject(logged);
    return {
      label: 'changelog',
      title: `${logged.name} changelog`,
      subtitle: releases[0]
        ? `${releases.length} ${releases.length === 1 ? 'release' : 'releases'} · latest v${releases[0].version}`
        : 'no releases yet',
      accent:
        'handle' in logged
          ? logged.accent
          : (model.memberByHandle(logged.owner)?.accent ?? ACCENTS[0]),
    };
  }
  const blogOf = path.match(/^(.+)\/blog$/)?.[1];
  const writer = blogOf ? model.resolve(blogOf).member : undefined;
  if (writer) {
    return {
      label: 'writing',
      title: `${writer.name} writes`,
      subtitle: `${model.postsBy(writer).length} posts`,
      accent: writer.accent,
    };
  }
  const { project, member } = model.resolve(path);
  if (member) {
    return {
      label: 'member',
      title: member.name,
      subtitle: member.headline ?? `@${member.github}`,
      accent: member.accent,
    };
  }
  if (project) {
    return {
      label:
        project.url?.replace('https://', '') ?? `${project.slug} · ${STATUS_LABEL[project.status]}`,
      title: project.name,
      subtitle: project.summary,
      accent: model.memberByHandle(project.owner)?.accent ?? ACCENTS[0],
    };
  }
  return undefined;
}

export function shareAlt({ title, subtitle }: ShareCard) {
  return `${title.replace(/[.!?]+$/, '')}. ${subtitle}`;
}

export function shareHash(card: ShareCard) {
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(card)) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function sharePath(path: string, card: ShareCard) {
  return `/share${path === '/' ? '/home' : path}.png?v=${shareHash(card)}`;
}

import {
  BLOCK_TYPES,
  EMBED_HOSTS,
  LIMITS,
  PROFILE_FIELDS,
  type Block,
  type BlockType,
  type ProfileFields,
  type ShortLink,
} from './profile.ts';

export const RESERVED = new Set([
  'admin',
  'api',
  'assets',
  'auth',
  'blog',
  'changelog',
  'edit',
  'epics',
  'feed',
  'go',
  'health',
  'internal',
  'kit',
  'live',
  'llms.txt',
  'members',
  'messages',
  'new',
  'privacy',
  'projects',
  'search',
  'settings',
  'share',
  'sign-in',
  'sitemap.xml',
  'status',
  'uploads',
]);

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/;
const HEX = /^#[0-9a-f]{6}$/i;

export function httpsUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 500) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'mailto:' && value.includes('@'));
  } catch {
    return false;
  }
}

export function aliasProblem(alias: string, taken: { slugs: Set<string>; aliases: Set<string> }) {
  if (typeof alias !== 'string' || !SLUG.test(alias)) {
    return 'An alias is 1 to 32 lowercase letters, digits or dashes, not starting or ending with a dash.';
  }
  if (RESERVED.has(alias)) {
    return `/${alias} is a page of the site.`;
  }
  if (taken.slugs.has(alias)) {
    return `/${alias} is a project, and projects come first.`;
  }
  if (taken.aliases.has(alias)) {
    return `/${alias} is another member's alias.`;
  }
  return null;
}

function text(value: unknown, max: number, required = true) {
  return typeof value === 'string' && value.length <= max && (!required || value.trim() !== '');
}

export function blockProblem(block: Block, uploads: Set<string>): string | null {
  switch (block.type) {
    case 'bio':
    case 'github':
    case 'timeline':
    case 'short-links':
    case 'writing':
      return null;
    case 'stack':
      return Array.isArray(block.groups) &&
        block.groups.length <= LIMITS.stackGroups &&
        block.groups.every(
          (group) =>
            text(group.group, 30) &&
            Array.isArray(group.items) &&
            group.items.length <= LIMITS.stackItems &&
            group.items.every((item) => text(item, 40)),
        )
        ? null
        : `Stack: up to ${LIMITS.stackGroups} groups of up to ${LIMITS.stackItems} named items.`;
    case 'links':
      return Array.isArray(block.links) &&
        block.links.length <= LIMITS.links &&
        block.links.every((link) => text(link.label, 30) && httpsUrl(link.url))
        ? null
        : `Links: up to ${LIMITS.links}, each with a label and an https or mailto address.`;
    case 'projects':
      return ['windows', 'rows'].includes(block.layout) &&
        (block.slugs === null ||
          (Array.isArray(block.slugs) && block.slugs.every((slug) => SLUG.test(slug))))
        ? null
        : 'Projects: a layout of windows or rows and a list of project slugs.';
    case 'gallery':
      return Array.isArray(block.images) &&
        block.images.length <= LIMITS.gallery &&
        block.images.every((image) => uploads.has(image.upload) && text(image.caption, 140, false))
        ? null
        : `Gallery: up to ${LIMITS.gallery} uploaded images with short captions.`;
    case 'text':
      return text(block.title, LIMITS.title, false) && text(block.body, LIMITS.text)
        ? null
        : `Text: a title up to ${LIMITS.title} characters and a body up to ${LIMITS.text}.`;
    case 'quote':
      return text(block.text, LIMITS.quote) && text(block.source, 80, false)
        ? null
        : `Quote: up to ${LIMITS.quote} characters and an optional source.`;
    case 'embed': {
      const host = httpsUrl(block.url) ? new URL(block.url).hostname : '';
      return EMBED_HOSTS.includes(host) && text(block.title, LIMITS.title)
        ? null
        : `Embed: a titled https link from ${EMBED_HOSTS.join(', ')}.`;
    }
    default:
      return 'Unknown block.';
  }
}

export function blocksProblem(blocks: unknown, uploads: Set<string>) {
  if (!Array.isArray(blocks) || blocks.length > LIMITS.blocks) {
    return `A page has at most ${LIMITS.blocks} blocks.`;
  }
  const ids = new Set<string>();
  for (const block of blocks as Block[]) {
    if (typeof block?.id !== 'string' || ids.has(block.id) || !BLOCK_TYPES.includes(block.type)) {
      return 'Every block needs a known type and its own id.';
    }
    ids.add(block.id);
    const problem = blockProblem(block, uploads);
    if (problem) {
      return problem;
    }
  }
  return null;
}

export function fieldsProblem(fields: Partial<ProfileFields>, uploads: Set<string>) {
  if (Object.keys(fields).some((key) => !(PROFILE_FIELDS as readonly string[]).includes(key))) {
    return 'That is not a field of a profile.';
  }
  if (fields.listed !== undefined && typeof fields.listed !== 'boolean') {
    return 'Listed is on or off.';
  }
  if (fields.name != null && !text(fields.name, LIMITS.name)) {
    return `A name is 1 to ${LIMITS.name} characters.`;
  }
  if (fields.headline != null && !text(fields.headline, LIMITS.headline, false)) {
    return `A headline is at most ${LIMITS.headline} characters.`;
  }
  if (fields.bio != null && !text(fields.bio, LIMITS.bio, false)) {
    return `A bio is at most ${LIMITS.bio} characters.`;
  }
  if (fields.accent != null && !HEX.test(fields.accent)) {
    return 'An accent is a colour like #6f8fd1.';
  }
  for (const upload of [fields.avatarUpload, fields.coverUpload]) {
    if (upload != null && !uploads.has(upload)) {
      return 'That image is not one of your uploads.';
    }
  }
  return null;
}

export function shortLinkProblem(link: ShortLink) {
  if (!SLUG.test(link.name)) {
    return 'A short link name is lowercase letters, digits or dashes.';
  }
  return httpsUrl(link.url) ? null : 'A short link points at an https address.';
}

export function defaultBlocks(existing: Block[]): Block[] {
  const found = (type: BlockType) => existing.find((block) => block.type === type);
  return [
    { id: 'bio', type: 'bio' },
    { id: 'projects', type: 'projects', slugs: null, layout: 'windows' },
    found('stack') ?? { id: 'stack', type: 'stack', groups: [] },
    { id: 'github', type: 'github' },
    { id: 'timeline', type: 'timeline' },
    found('links') ?? { id: 'links', type: 'links', links: [] },
    { id: 'short-links', type: 'short-links' },
  ];
}

export function newBlock(type: BlockType, id: string): Block {
  switch (type) {
    case 'stack':
      return { id, type, groups: [] };
    case 'links':
      return { id, type, links: [] };
    case 'projects':
      return { id, type, slugs: null, layout: 'windows' };
    case 'gallery':
      return { id, type, images: [] };
    case 'text':
      return { id, type, title: '', body: 'Write something.' };
    case 'quote':
      return { id, type, text: 'A line worth keeping.', source: '' };
    case 'embed':
      return { id, type, url: 'https://www.youtube.com/', title: 'A video' };
    default:
      return { id, type };
  }
}

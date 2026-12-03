import type { MemberLink, StackGroup } from './types';

export const BLOCK_TYPES = [
  'bio',
  'projects',
  'stack',
  'github',
  'timeline',
  'links',
  'short-links',
  'writing',
  'gallery',
  'text',
  'quote',
  'embed',
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export const BLOCK_LABEL: Record<BlockType, string> = {
  bio: 'bio',
  projects: 'projects',
  stack: 'stack',
  github: 'on github',
  timeline: 'releases',
  links: 'links',
  'short-links': 'short links',
  writing: 'writing',
  gallery: 'gallery',
  text: 'text',
  quote: 'quote',
  embed: 'embed',
};

export interface GalleryImage {
  upload: string;
  caption: string;
}

export type Block =
  | { id: string; type: 'bio' | 'github' | 'timeline' | 'short-links' | 'writing' }
  | { id: string; type: 'stack'; groups: StackGroup[] }
  | { id: string; type: 'links'; links: MemberLink[] }
  | { id: string; type: 'projects'; slugs: string[] | null; layout: 'windows' | 'rows' }
  | { id: string; type: 'gallery'; images: GalleryImage[] }
  | { id: string; type: 'text'; title: string; body: string }
  | { id: string; type: 'quote'; text: string; source: string }
  | { id: string; type: 'embed'; url: string; title: string };

export const UPLOAD_WIDTHS = {
  avatar: [256, 96],
  cover: [1600, 800],
  gallery: [1600, 800],
  screenshot: [1600, 800],
  post: [1600, 800],
} as const;

export type UploadKind = keyof typeof UPLOAD_WIDTHS;

export const UPLOAD_LIMIT = 5 * 1024 * 1024;

export const UPLOAD_BODY_LIMIT = UPLOAD_LIMIT + 65_536;

export const UPLOAD_TOO_LARGE = 'Images are up to 5 MB.';

export class Refused extends Error {
  override name = 'Refused';
}

export function isRefused(error: unknown): error is Refused {
  return error instanceof Error && error.name === 'Refused';
}

export function isUploadKind(kind: unknown): kind is UploadKind {
  return typeof kind === 'string' && Object.hasOwn(UPLOAD_WIDTHS, kind);
}

export function uploadUrl(id: string, kind: UploadKind, size: 'large' | 'small' = 'large') {
  return `/uploads/${id}/${UPLOAD_WIDTHS[kind][size === 'large' ? 0 : 1]}.webp`;
}

export function avatarSrc(url: string, pixels: number) {
  if (!url.startsWith('https://avatars.githubusercontent.com/')) {
    return url;
  }
  const sized = new URL(url);
  sized.searchParams.set('s', String(pixels * 2));
  return sized.href;
}

export interface ShortLink {
  name: string;
  url: string;
  listed: boolean;
}

export interface ProfileFields {
  name: string | null;
  alias: string | null;
  headline: string | null;
  bio: string | null;
  accent: string | null;
  avatarUpload: string | null;
  coverUpload: string | null;
  listed: boolean;
}

export interface Profile extends ProfileFields {
  handle: string;
  blocks: Block[];
  edited: boolean;
}

export const PROFILE_FIELDS = [
  'name',
  'alias',
  'headline',
  'bio',
  'accent',
  'avatarUpload',
  'coverUpload',
  'listed',
] as const satisfies readonly (keyof ProfileFields)[];

export const LIMITS = {
  blocks: 20,
  name: 60,
  headline: 90,
  bio: 1200,
  links: 12,
  stackGroups: 10,
  stackItems: 16,
  gallery: 12,
  text: 2000,
  title: 80,
  quote: 400,
  shortLinks: 30,
};

export const EMBED_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
  'codepen.io',
  'www.figma.com',
  'www.loom.com',
];

export function embedSource(url: string) {
  const parsed = new URL(url);
  const host = parsed.hostname;
  if (host === 'youtu.be') {
    return `https://www.youtube-nocookie.com/embed/${parsed.pathname.slice(1)}`;
  }
  if (host.endsWith('youtube.com')) {
    const id = parsed.searchParams.get('v') ?? parsed.pathname.split('/').pop();
    return `https://www.youtube-nocookie.com/embed/${id}`;
  }
  if (host === 'vimeo.com') {
    return `https://player.vimeo.com/video${parsed.pathname}`;
  }
  if (host === 'codepen.io') {
    return url.replace('/pen/', '/embed/');
  }
  if (host === 'www.figma.com') {
    return `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url)}`;
  }
  if (host === 'www.loom.com') {
    return url.replace('/share/', '/embed/');
  }
  return url;
}

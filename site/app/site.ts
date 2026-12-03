interface Base<Kind extends string, T> {
  kind: Kind;
  label: string;
  default: T;
}

export type TextSetting = Base<'text', string> & {
  max: number;
  optional: boolean;
  variables: readonly string[];
};
export type NumberSetting = Base<'number', number> & { min: number; max: number };
export type OrderItem = { id: string; on: boolean };
export type OrderSetting = Base<'order', OrderItem[]> & { options: readonly string[] };
export type ChoiceSetting = Base<'choice', string> & { options: readonly string[] };
export type Setting = TextSetting | NumberSetting | OrderSetting | ChoiceSetting;

export const text = (
  label: string,
  value: string,
  max = 120,
  optional = false,
  variables: readonly string[] = [],
): TextSetting => ({ kind: 'text', label, default: value, max, optional, variables });
const order = (label: string, options: readonly string[], hidden: string[] = []): OrderSetting => ({
  kind: 'order',
  label,
  options,
  default: options.map((id) => ({ id, on: !hidden.includes(id) })),
});

export const HOME_SECTIONS = [
  'hero',
  'ticker',
  'timeline',
  'featured',
  'members',
  'writing',
  'more',
] as const;
export const RAIL_PANELS = ['members', 'messages', 'console', 'changelog', 'running'] as const;
export const COUNTERS = ['members', 'projects', 'live', 'releases', 'deploys'] as const;
export const NAV = [
  'members',
  'epics',
  'projects',
  'blog',
  'changelog',
  'messages',
  'status',
  'github',
] as const;
export const MOTION = [
  'backdrop',
  'mark',
  'tilt',
  'spotlight',
  'magnetic',
  'counters',
  'ticker',
  'orbit',
] as const;

export const ACCENTS = [
  '#6f8fd1',
  '#c9a15f',
  '#8fb86a',
  '#a98fd6',
  '#d47a86',
  '#5fb3b3',
  '#d08a52',
  '#9aa7b8',
];
export const TIMELINE_DAYS = 60;
export const RAIL_RELEASES = 2;
export const CONSOLE_LINES = 12;

export const SITE_SETTINGS = {
  'site.name': text('Site name', 'Project Graphite', 40),
  'site.footer': text(
    'Footer line',
    'Project Graphite · Made for Learning · Made for Fun · Made for Everyone',
  ),
  'site.nav': order('Navigation', NAV, ['status']),
  'home.sections': order('Sections', HOME_SECTIONS),
  'home.hero.eyebrow': text('Hero eyebrow', 'members / epics / projects', 60, true),
  'home.hero.headline': text(
    'Hero headline',
    'Software built in the open by the members of Project Graphite.',
    90,
  ),
  'home.hero.paragraph': text(
    'Hero paragraph',
    'Every project has its own repository and its own subdomain. Deployed work runs on one shared host; source-only work is labelled as such.',
    320,
  ),
  'home.hero.primary': text('Primary action', 'explore projects', 30),
  'home.counters': order('Counters', COUNTERS),
  'home.featured.title': text('Featured heading', 'Featured projects', 60),
  'home.featured.description': text('Featured description', '', 200, true),
  'home.members.title': text('Members heading', 'Meet the members', 60),
  'home.members.description': text('Members description', '', 200, true),
  'home.writing.title': text('Writing heading', 'Latest writing', 60),
  'home.more.title': text('More projects heading', 'More projects', 60),
  'home.rail': order('Rail panels', RAIL_PANELS, ['running']),
  'blog.title': text('Blog heading', 'Writing', 60),
  'blog.intro': text(
    'Blog introduction',
    'Notes, releases and lessons from the members, as they happen.',
    240,
    true,
  ),
  'blog.project.title': text('Writing about a project heading', 'writing about it', 60),
  'messages.intro': text(
    'Messages introduction',
    'Leave a message for the members. Public messages go straight on the wall; private ones are only for us.',
    300,
  ),
  'subscribe.intro': text(
    'Subscribe introduction',
    'New writing lands in your inbox as it publishes, or once a week in one email. Nothing else, ever.',
    240,
  ),
} satisfies Record<string, Setting>;

export type SiteSettingKey = keyof typeof SITE_SETTINGS;
export type SiteValues = { [K in SiteSettingKey]: (typeof SITE_SETTINGS)[K]['default'] };

export function siteDefaults() {
  return Object.fromEntries(
    Object.entries(SITE_SETTINGS).map(([key, setting]) => [key, structuredClone(setting.default)]),
  ) as SiteValues;
}

export function publicSettings<Prefix extends string>(values: SiteValues, prefix: Prefix) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => key.startsWith(prefix) && Object.hasOwn(SITE_SETTINGS, key),
    ),
  ) as Pick<SiteValues, Extract<SiteSettingKey, `${Prefix}${string}`>>;
}

export function visible(items: OrderItem[]) {
  return items.filter((item) => item.on).map((item) => item.id);
}

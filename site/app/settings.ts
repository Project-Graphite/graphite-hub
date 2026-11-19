interface Base<Kind extends string, T> {
  kind: Kind;
  label: string;
  default: T;
}

export type TextSetting = Base<'text', string> & {
  max: number;
  multiline: boolean;
  optional: boolean;
  variables: readonly string[];
};
export type NumberSetting = Base<'number', number> & { min: number; max: number };
export type OrderItem = { id: string; on: boolean };
export type OrderSetting = Base<'order', OrderItem[]> & { options: readonly string[] };
export type ChoiceSetting = Base<'choice', string> & { options: readonly string[] };
export type Setting = TextSetting | NumberSetting | OrderSetting | ChoiceSetting;

const text = (
  label: string,
  value: string,
  max = 120,
  multiline = false,
  optional = false,
  variables: readonly string[] = [],
): TextSetting => ({
  kind: 'text',
  label,
  default: value,
  max,
  multiline,
  optional,
  variables,
});
const template = (
  label: string,
  value: string,
  max: number,
  multiline: boolean,
  variables: readonly string[],
) => text(label, value, max, multiline, false, variables);
const number = (label: string, value: number, min: number, max: number): NumberSetting => ({
  kind: 'number',
  label,
  default: value,
  min,
  max,
});
const order = (label: string, options: readonly string[], hidden: string[] = []): OrderSetting => ({
  kind: 'order',
  label,
  options,
  default: options.map((id) => ({ id, on: !hidden.includes(id) })),
});
const choice = (label: string, options: readonly string[], value: string): ChoiceSetting => ({
  kind: 'choice',
  label,
  options,
  default: value,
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
  'field',
  'mark',
  'tilt',
  'spotlight',
  'magnetic',
  'counters',
  'ticker',
  'orbit',
] as const;
export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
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

export const SETTINGS = {
  'site.name': text('Site name', 'Project Graphite', 40),
  'site.footer': text(
    'Footer line',
    'Project Graphite · Made for Learning · Made for Fun · Made for Everyone',
  ),
  'site.nav': order('Navigation', NAV, ['status']),
  'home.sections': order('Sections', HOME_SECTIONS),
  'home.hero.eyebrow': text('Hero eyebrow', 'members / epics / projects', 60, false, true),
  'home.hero.headline': text(
    'Hero headline',
    'Software built in the open by the members of Project Graphite.',
    90,
  ),
  'home.hero.paragraph': text(
    'Hero paragraph',
    'Every project has its own repository and its own subdomain. Deployed work runs on one shared host; source-only work is labelled as such.',
    320,
    true,
  ),
  'home.hero.primary': text('Primary action', 'explore projects', 30),
  'home.counters': order('Counters', COUNTERS),
  'home.featured.title': text('Featured heading', 'Featured projects', 60),
  'home.featured.description': text('Featured description', '', 200, true, true),
  'home.members.title': text('Members heading', 'Meet the members', 60),
  'home.members.description': text('Members description', '', 200, true, true),
  'home.writing.title': text('Writing heading', 'Latest writing', 60),
  'home.more.title': text('More projects heading', 'More projects', 60),
  'home.rail': order('Rail panels', RAIL_PANELS, ['members', 'running']),
  'blog.title': text('Blog heading', 'Writing', 60),
  'blog.intro': text(
    'Blog introduction',
    'Notes, releases and lessons from the members, as they happen.',
    240,
    true,
    true,
  ),
  'blog.project.title': text('Writing about a project heading', 'writing about it', 60),
  'messages.intro': text(
    'Messages introduction',
    'Leave a message for the members. Public messages go straight on the wall; private ones are only for us.',
    300,
    true,
  ),
  'subscribe.intro': text(
    'Subscribe introduction',
    'New writing lands in your inbox as it publishes, or once a week in one email. Nothing else, ever.',
    240,
    true,
  ),
  'email.from.name': text('Sender name', 'Project Graphite', 60),
  'email.reply_to': text('Reply-to address', '', 120, false, true),
  'email.hourly': number('Emails an hour', 20, 5, 100),
  'email.digest.day': choice('Digest day', WEEKDAYS, 'monday'),
  'email.digest.hour': number('Digest hour, UTC', 8, 0, 23),
  'email.confirm.subject': template(
    'Confirmation subject',
    'Confirm your subscription to {{site}}',
    120,
    false,
    ['site', 'what'],
  ),
  'email.confirm.body': template(
    'Confirmation introduction',
    'One click and you will get {{what}} from {{site}}. If this was not you, ignore this email and nothing happens.',
    400,
    true,
    ['site', 'what'],
  ),
  'email.post.subject': template(
    'New post subject',
    '{{author}} published: {{title}}',
    120,
    false,
    ['title', 'author', 'site'],
  ),
  'email.post.body': template(
    'New post introduction',
    '{{author}} just published a new post{{about}}.',
    400,
    true,
    ['title', 'author', 'about', 'site'],
  ),
  'email.digest.subject': template(
    'Digest subject',
    'This week on {{site}}: {{count}} new {{posts}}',
    120,
    false,
    ['count', 'posts', 'site'],
  ),
  'email.digest.body': template(
    'Digest introduction',
    'What the members wrote this week, in one place.',
    400,
    true,
    ['count', 'posts', 'site'],
  ),
  'email.footer': template(
    'Email footer',
    'You get this because you subscribed to {{what}} at {{site}}.',
    200,
    true,
    ['site', 'what'],
  ),
} satisfies Record<string, Setting>;

export type SettingKey = keyof typeof SETTINGS;
export type Values = { [K in SettingKey]: (typeof SETTINGS)[K]['default'] };
export type KeyOfKind<Kind extends Setting['kind']> = {
  [K in SettingKey]: (typeof SETTINGS)[K]['kind'] extends Kind ? K : never;
}[SettingKey];

const VARIABLE = /\{\{(\w+)\}\}/g;

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

export function problem(key: SettingKey, value: unknown): string | null {
  const setting: Setting = SETTINGS[key];
  switch (setting.kind) {
    case 'text': {
      if (
        typeof value !== 'string' ||
        (!setting.optional && value.trim().length === 0) ||
        value.length > setting.max
      ) {
        return `${setting.label} must be ${setting.optional ? 'at most' : '1 to'} ${setting.max} characters.`;
      }
      const unknown = [...value.matchAll(VARIABLE)].find(
        ([, name]) => setting.variables.length > 0 && !setting.variables.includes(name),
      );
      return unknown
        ? `${setting.label} can use ${setting.variables.map((name) => `{{${name}}}`).join(', ')}, not ${unknown[0]}.`
        : null;
    }
    case 'number':
      return Number.isInteger(value) &&
        (value as number) >= setting.min &&
        (value as number) <= setting.max
        ? null
        : `${setting.label} must be a whole number from ${setting.min} to ${setting.max}.`;
    case 'order': {
      const items = value as OrderItem[];
      const ids = Array.isArray(items) ? items.map((item) => item?.id) : [];
      return Array.isArray(items) &&
        items.every((item) => typeof item?.on === 'boolean') &&
        ids.length === setting.options.length &&
        setting.options.every((option) => ids.includes(option))
        ? null
        : `${setting.label} must list each of ${setting.options.join(', ')} once.`;
    }
    case 'choice':
      return typeof value === 'string' && setting.options.includes(value)
        ? null
        : `${setting.label} must be one of ${setting.options.join(', ')}.`;
  }
}

export function fill(template: string, values: Record<string, string>) {
  return template.replace(VARIABLE, (match, name: string) => values[name] ?? match);
}

export function defaults(): Values {
  return Object.fromEntries(
    Object.entries(SETTINGS).map(([key, setting]) => [key, structuredClone(setting.default)]),
  ) as Values;
}

export type PublicSettingKey = Exclude<SettingKey, `email.${string}`>;
export type PublicValues = Pick<Values, PublicSettingKey>;

export function publicSettings(values: Values) {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => !key.startsWith('email.')),
  ) as PublicValues;
}

export function visible(items: OrderItem[]) {
  return items.filter((item) => item.on).map((item) => item.id);
}

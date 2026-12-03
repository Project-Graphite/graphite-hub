import {
  SITE_SETTINGS,
  text,
  type ChoiceSetting,
  type NumberSetting,
  type OrderItem,
  type Setting,
  type SiteSettingKey,
} from './site.ts';

export * from './site.ts';

const template = (label: string, value: string, max: number, variables: readonly string[]) =>
  text(label, value, max, false, variables);
const number = (label: string, value: number, min: number, max: number): NumberSetting => ({
  kind: 'number',
  label,
  default: value,
  min,
  max,
});
const choice = (label: string, options: readonly string[], value: string): ChoiceSetting => ({
  kind: 'choice',
  label,
  options,
  default: value,
});

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

export const SETTINGS = {
  ...SITE_SETTINGS,
  'email.from.name': text('Sender name', 'Project Graphite', 60),
  'email.reply_to': text('Reply-to address', '', 120, true),
  'email.hourly': number('Emails an hour', 20, 5, 100),
  'email.digest.day': choice('Digest day', WEEKDAYS, 'monday'),
  'email.digest.hour': number('Digest hour, UTC', 8, 0, 23),
  'email.confirm.subject': template(
    'Confirmation subject',
    'Confirm your subscription to {{site}}',
    120,
    ['site', 'what'],
  ),
  'email.confirm.body': template(
    'Confirmation introduction',
    'One click and you will get {{what}} from {{site}}. If this was not you, ignore this email and nothing happens.',
    400,
    ['site', 'what'],
  ),
  'email.post.subject': template('New post subject', '{{author}} published: {{title}}', 120, [
    'title',
    'author',
    'site',
  ]),
  'email.post.body': template(
    'New post introduction',
    '{{author}} just published a new post{{about}}.',
    400,
    ['title', 'author', 'about', 'site'],
  ),
  'email.digest.subject': template(
    'Digest subject',
    'This week on {{site}}: {{count}} new {{posts}}',
    120,
    ['count', 'posts', 'site'],
  ),
  'email.digest.body': template(
    'Digest introduction',
    'What the members wrote this week, in one place.',
    400,
    ['count', 'posts', 'site'],
  ),
  'email.footer': template(
    'Email footer',
    'You get this because you subscribed to {{what}} at {{site}}.',
    200,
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

export type PublicValues = Pick<Values, SiteSettingKey>;

export function publicSettings<Prefix extends string>(values: Values, prefix: Prefix) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => key.startsWith(prefix) && Object.hasOwn(SITE_SETTINGS, key),
    ),
  ) as Pick<PublicValues, Extract<SiteSettingKey, `${Prefix}${string}`>>;
}

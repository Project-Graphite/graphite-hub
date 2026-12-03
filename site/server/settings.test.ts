import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { defaults, fill, problem, publicSettings, SETTINGS } from '../app/settings.ts';
import { createSettings, SettingRefused } from './settings.ts';
import { accentsFor } from './snapshot.ts';
import { memoryDatabase, recordingBus } from './testing.ts';

const RETIRED = [
  'site.motion',
  'site.accents',
  'home.ticker.kinds',
  'home.ticker.count',
  'home.timeline.days',
  'home.featured.count',
  'home.writing.count',
  'home.more.count',
  'rail.changelog.count',
  'rail.console.lines',
  'blog.filmstrip.count',
  'blog.page.count',
];

describe('setting validation', () => {
  it('accepts every default', () => {
    for (const [key, value] of Object.entries(defaults())) {
      assert.equal(problem(key as keyof ReturnType<typeof defaults>, value), null, key);
    }
  });

  it('refuses values outside each kind', () => {
    assert.match(problem('email.hourly', 3)!, /5 to 100/);
    assert.match(problem('email.hourly', 30.5)!, /whole number/);
    assert.match(problem('site.name', '')!, /1 to 40/);
    assert.match(problem('home.sections', [{ id: 'hero', on: true }])!, /once/);
    assert.match(problem('email.digest.day', 'someday')!, /one of monday/);
  });

  it('keeps the 33 settings that are content and none of the retired ones', () => {
    assert.equal(Object.keys(SETTINGS).length, 33);
    assert.deepEqual(
      RETIRED.filter((key) => Object.hasOwn(SETTINGS, key)),
      [],
    );
  });

  it('lets the hero eyebrow be emptied, which hides it', () => {
    assert.equal(problem('home.hero.eyebrow', ''), null);
  });

  it('refuses a variable the email does not have and fills the ones it has', () => {
    assert.match(
      problem('email.post.subject', 'New: {{title}} by {{writer}}')!,
      /not \{\{writer\}\}/,
    );
    assert.equal(problem('email.post.subject', 'New: {{title}} by {{author}}'), null);
    assert.equal(problem('site.footer', 'Curly {{braces}} are only text here'), null);
    assert.equal(
      fill('{{author}} wrote {{title}}{{about}}', { author: 'Amr', title: 'Hub' }),
      'Amr wrote Hub{{about}}',
    );
  });
});

describe('settings', () => {
  it('stores a valid value, records its version and publishes the change', async () => {
    const db = memoryDatabase();
    const { bus, published } = recordingBus();
    const settings = createSettings(db, bus);
    const reordered = [...defaults()['home.sections']].reverse();

    await settings.set('home.sections', reordered, 'amrmscll');

    assert.deepEqual(settings.get()['home.sections'], reordered);
    assert.equal(settings.history('home.sections').length, 1);
    assert.deepEqual(
      published.map((event) => [event.topic, event.key]),
      [['settings', 'home']],
    );
  });

  it('refuses unknown keys and invalid values without storing them', async () => {
    const settings = createSettings(memoryDatabase(), recordingBus().bus);
    await assert.rejects(settings.set('home.nope', 1, 'amrmscll'), SettingRefused);
    await assert.rejects(settings.set('email.hourly', 999, 'amrmscll'), SettingRefused);
    assert.equal(settings.get()['email.hourly'], defaults()['email.hourly']);
  });

  it('reverts to an earlier version as a new version', async () => {
    const settings = createSettings(memoryDatabase(), recordingBus().bus);
    await settings.set('email.hourly', 10, 'amrmscll');
    await settings.set('email.hourly', 50, 'amrmscll');
    const [, first] = settings.history('email.hourly');

    await settings.revert(first.id, 'amrmscll');

    assert.equal(settings.get()['email.hourly'], 10);
    assert.equal(settings.history('email.hourly').length, 3);
  });

  it('refuses to write a retired key and reads past a stored one', async () => {
    const db = memoryDatabase();
    const settings = createSettings(db, recordingBus().bus);
    db.prepare(
      "INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES ('home.featured.count', '5', 'amrmscll', '2026-11-01T00:00:00.000Z')",
    ).run();

    await assert.rejects(settings.set('home.featured.count', 5, 'amrmscll'), SettingRefused);
    assert.deepEqual(settings.get(), defaults());
  });
});

describe('migration 010', () => {
  it('removes the retired values and their history and keeps every other row', () => {
    const db = memoryDatabase();
    const store = db.prepare(
      "INSERT INTO site_settings (key, value, updated_by, updated_at) VALUES (?, ?, 'amrmscll', '2026-11-01T00:00:00.000Z')",
    );
    const version = db.prepare(
      "INSERT INTO versions (kind, key, blob, by, at) VALUES (?, ?, ?, 'amrmscll', '2026-11-01T00:00:00.000Z')",
    );
    for (const key of [...RETIRED, 'site.nav', 'home.rail']) {
      store.run(key, '1');
      version.run('settings', key, '1');
    }
    version.run('profile', 'site.motion', '{}');

    db.exec(
      readFileSync(new URL('./migrations/010-retired-settings.sql', import.meta.url), 'utf8'),
    );

    assert.deepEqual(
      db
        .prepare('SELECT key FROM site_settings ORDER BY key')
        .all()
        .map((row) => row.key),
      ['home.rail', 'site.nav'],
    );
    assert.deepEqual(
      db
        .prepare('SELECT kind, key FROM versions ORDER BY kind, key')
        .all()
        .map((row) => `${row.kind as string} ${row.key as string}`),
      ['profile site.motion', 'settings home.rail', 'settings site.nav'],
    );
  });
});

describe('public settings', () => {
  it('leaves out every email setting and keeps the rest', () => {
    const sent = publicSettings(defaults(), '');
    assert.deepEqual(
      Object.keys(sent),
      Object.keys(defaults()).filter((key) => !key.startsWith('email.')),
    );
    assert.equal(sent['site.name'], 'Project Graphite');
    assert.doesNotMatch(JSON.stringify(sent), /"email\.|\{\{/);
  });

  it('gives each slice only the keys under its prefix and never an email setting', () => {
    for (const prefix of ['site.', 'home.', 'blog.', 'blog.project.', 'messages.', 'subscribe.']) {
      const sent = publicSettings(defaults(), prefix);
      assert.ok(Object.keys(sent).length > 0, prefix);
      assert.ok(
        Object.keys(sent).every((key) => key.startsWith(prefix)),
        prefix,
      );
      assert.doesNotMatch(JSON.stringify(sent), /"email\.|\{\{/, prefix);
    }
    assert.deepEqual(publicSettings(defaults(), 'email.'), {});
  });

  it('gives the shell the site name, the footer and the navigation', () => {
    assert.deepEqual(Object.keys(publicSettings(defaults(), 'site.')).sort(), [
      'site.footer',
      'site.name',
      'site.nav',
    ]);
  });
});

describe('member accents', () => {
  it('keeps chosen accents and gives the rest the next unused colours in order', () => {
    const accents = accentsFor(
      ['amrmscll', 'abdallah', 'zed'],
      new Map([['amrmscll', '#6f8fd1']]),
      ['#6f8fd1', '#c9a15f', '#8fb86a'],
    );
    assert.deepEqual(Object.fromEntries(accents), {
      amrmscll: '#6f8fd1',
      abdallah: '#c9a15f',
      zed: '#8fb86a',
    });
  });
});

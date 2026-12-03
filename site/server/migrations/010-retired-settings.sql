DELETE FROM site_settings WHERE key IN (
  'site.motion', 'site.accents', 'home.ticker.kinds', 'home.ticker.count', 'home.timeline.days',
  'home.featured.count', 'home.writing.count', 'home.more.count', 'rail.changelog.count',
  'rail.console.lines', 'blog.filmstrip.count', 'blog.page.count'
);
DELETE FROM versions WHERE kind = 'settings' AND key IN (
  'site.motion', 'site.accents', 'home.ticker.kinds', 'home.ticker.count', 'home.timeline.days',
  'home.featured.count', 'home.writing.count', 'home.more.count', 'rail.changelog.count',
  'rail.console.lines', 'blog.filmstrip.count', 'blog.page.count'
);

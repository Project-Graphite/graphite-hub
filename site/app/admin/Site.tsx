import { Link } from 'react-router';

const PAGES = [
  ['/', 'The hero, the sections and their order, counters, the rail, navigation, the footer'],
  ['/blog', 'The heading and the introduction'],
  ['/messages', 'The introduction above the wall'],
  ['/subscribe', 'The introduction above the form'],
] as const;

export function Site() {
  return (
    <div className="site-pages">
      <p className="admin-quiet">
        Every page is edited where it stands. Open one here, or press <span className="kbd">e</span>{' '}
        on any page.
      </p>
      <ul>
        {PAGES.map(([path, what]) => (
          <li key={path}>
            <Link to={`${path}?edit`}>
              <span className="path">{path}</span>
              <span className="what">{what}</span>
              <span className="arrow">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

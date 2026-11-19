import { Link, useFetcher } from 'react-router';
import { plural } from '../format';
import { useRoot } from '../hub';
import type { loader } from '../routes/admin';
import { Bounces, Sends, when } from './Sends';

type Data = Awaited<ReturnType<typeof loader>>;

function ErrorRow({ error }: { error: Data['errors'][number] }) {
  const resolve = useFetcher();
  const csrf = useRoot()!.csrf ?? '';
  return (
    <li className="trouble" data-resolved={error.resolvedAt ? '' : undefined}>
      <strong>{error.message}</strong>
      <span className="count">{error.count} times</span>
      <span className="meta">
        <span>{error.route ?? 'no route'}</span>
        <span>{when(error.lastAt)}</span>
        <span>{error.fingerprint}</span>
        {error.requestId && <span>{error.requestId}</span>}
      </span>
      {error.resolvedAt ? (
        <span className="admin-quiet">resolved {when(error.resolvedAt)}</span>
      ) : (
        <button
          type="button"
          className="chip-button"
          disabled={resolve.state !== 'idle'}
          onClick={() =>
            resolve.submit(
              { csrf, intent: 'resolve', fingerprint: error.fingerprint },
              { method: 'post' },
            )
          }
        >
          resolve
        </button>
      )}
    </li>
  );
}

export function Attention({ waiting, errors, email }: Pick<Data, 'waiting' | 'errors' | 'email'>) {
  const open = errors.filter((error) => !error.resolvedAt);
  const resolved = errors.filter((error) => error.resolvedAt);
  const failed = email.recent.filter((send) => send.status !== 'sent' && send.status !== 'queued');
  const clear =
    waiting === 0 && open.length === 0 && failed.length === 0 && email.bounces.length === 0;

  return (
    <div className="attention">
      {clear && <p className="admin-quiet">Nothing needs you right now.</p>}
      {waiting > 0 && (
        <p className="attention-line">
          <b>{waiting}</b> {plural(waiting, 'message is', 'messages are')} waiting for a decision.
          <Link to="/messages" className="rule-link">
            moderate
          </Link>
        </p>
      )}
      {open.length > 0 && (
        <>
          <h3 className="admin-label">
            {open.length} open {plural(open.length, 'error')}
          </h3>
          <ul className="troubles">
            {open.map((error) => (
              <ErrorRow key={error.fingerprint} error={error} />
            ))}
          </ul>
        </>
      )}
      {failed.length > 0 && (
        <>
          <h3 className="admin-label">sends that failed</h3>
          <Sends sends={failed} />
        </>
      )}
      {email.bounces.length > 0 && (
        <>
          <h3 className="admin-label">addresses that bounced</h3>
          <Bounces bounces={email.bounces} />
        </>
      )}
      {resolved.length > 0 && (
        <details className="resolved">
          <summary>
            {resolved.length} resolved {plural(resolved.length, 'error')}
          </summary>
          <ul className="troubles">
            {resolved.map((error) => (
              <ErrorRow key={error.fingerprint} error={error} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

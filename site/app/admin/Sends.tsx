import type { loader } from '../routes/admin';

type Email = Awaited<ReturnType<typeof loader>>['email'];

export const when = (iso: string) => iso.slice(0, 16).replace('T', ' ');

export function Sends({ sends }: { sends: Email['recent'] }) {
  return (
    <ol className="sends">
      {sends.map((send) => (
        <li key={send.id} data-status={send.status}>
          <span className="status" data-status={send.status}>
            {send.status}
          </span>
          <span className="kind" data-kind={send.kind}>
            {send.kind}
          </span>
          <span className="who">{send.email}</span>
          <span className="when">
            {when(send.at)}
            {send.attempts > 1 && `, ${send.attempts} tries`}
          </span>
          {send.error && <span className="why">{send.error}</span>}
        </li>
      ))}
    </ol>
  );
}

export function Bounces({ bounces }: { bounces: Email['bounces'] }) {
  return (
    <ol className="sends">
      {bounces.map((bounce) => (
        <li key={bounce.id} data-status="bounced">
          <span className="status" data-status="bounced">
            suppressed
          </span>
          <span className="who">{bounce.email}</span>
          <span className="when">{when(bounce.at)}</span>
          <span className="why">{bounce.reason}</span>
        </li>
      ))}
    </ol>
  );
}

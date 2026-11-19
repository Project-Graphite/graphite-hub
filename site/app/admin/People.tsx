import { Link, useFetcher } from 'react-router';
import { Avatar } from '../components/kit/basics';
import { Confirm } from '../components/kit/controls';
import { useRoot } from '../hub';
import { useSpotlight } from '../motion/motion';
import type { Member } from '../types';

function Seat({ member }: { member: Member }) {
  const spot = useSpotlight<HTMLAnchorElement>();
  return (
    <Link ref={spot} to={member.path} className="seat spot">
      <Avatar member={member} size="md" />
      <span className="who">
        <strong>{member.name}</strong>
        <span>{member.path}</span>
      </span>
      {!member.listed && <span className="mark">unlisted</span>}
    </Link>
  );
}

export function People() {
  const root = useRoot()!;
  const signOut = useFetcher();
  return (
    <div className="people">
      <ul className="seats">
        {root.directory.members.map((member) => (
          <li key={member.handle}>
            <Seat member={member} />
          </li>
        ))}
      </ul>
      <p className="people-sessions">
        Signing everyone out ends every session, yours included.
        <Confirm
          label="sign everyone out"
          sure="sure? you too"
          disabled={signOut.state !== 'idle'}
          act={() =>
            signOut.submit(
              { csrf: root.csrf ?? '', intent: 'sign-out-everyone' },
              { method: 'post' },
            )
          }
        />
      </p>
    </div>
  );
}

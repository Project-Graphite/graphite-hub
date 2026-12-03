import { lazy, Suspense } from 'react';
import { data, redirect } from 'react-router';
import type { Route } from './+types/admin';
import '../admin/admin.css';
import { Attention } from '../admin/Attention';
import { People } from '../admin/People';
import { Site } from '../admin/Site';
import { Band } from '../components/kit/basics';
import { Fact, PageHeader } from '../components/kit/page';
import { Page } from '../components/Shell';
import { hubContext, type Hub } from '../context';
import { EverySetting } from '../editing';
import { plural } from '../format';
import { useRoot } from '../hub';
import { validEmail } from '../subscribe';
import { topicsFor } from '../topics';

const Mail = lazy(() => import('../admin/Mail'));

export const handle = topicsFor('admin');

function owner(hub: Hub) {
  if (!hub.viewer?.owner) {
    throw data(null, { status: 404 });
  }
  return hub.viewer;
}

export function loader({ context }: Route.LoaderArgs) {
  const hub = context.get(hubContext);
  owner(hub);
  const preview = (kind: 'confirm' | 'post' | 'digest') => {
    const { body, values } = hub.subscribers.preview(kind);
    return { body, values };
  };
  return {
    errors: hub.admin.errors(),
    waiting: hub.messages.queue().length,
    email: hub.subscribers.overview(),
    settings: hub.settings,
    mail: { confirm: preview('confirm'), post: preview('post'), digest: preview('digest') },
  };
}

export async function action({ context, request }: Route.ActionArgs) {
  const hub = context.get(hubContext);
  const viewer = owner(hub);
  const form = await request.formData();
  if (request.headers.get('origin') !== hub.origin || form.get('csrf') !== hub.csrf) {
    throw data(null, { status: 403 });
  }
  switch (form.get('intent')) {
    case 'resolve':
      await hub.admin.resolveError(String(form.get('fingerprint')), viewer.login);
      return { ok: 'resolved' };
    case 'sign-out-everyone':
      await hub.admin.signOutEveryone(viewer.login);
      throw redirect('/');
    case 'test-email': {
      const to = String(form.get('to') ?? '')
        .trim()
        .toLowerCase();
      const kind = String(form.get('kind'));
      if (!validEmail(to) || !['confirm', 'post', 'digest'].includes(kind)) {
        return data({ error: 'Type an address to send the test to.' }, { status: 400 });
      }
      try {
        await hub.subscribers.sendTest(kind as 'confirm' | 'post' | 'digest', to);
      } catch (error) {
        const { code, responseCode } = error as { code?: unknown; responseCode?: unknown };
        hub.capture(
          new Error(
            `The test email was not delivered: ${String(code ?? 'no error code')}, SMTP ${String(responseCode ?? 'no response')}`,
          ),
          { route: '/admin test-email', requestId: hub.requestId },
        );
        return data(
          {
            error: `The test was not delivered: ${error instanceof Error ? error.message : String(error)}`,
          },
          { status: 400 },
        );
      }
      return { ok: `sent to ${to}` };
    }
  }
  throw data(null, { status: 400 });
}

const PARTS = [
  ['attention', 'needs attention'],
  ['mail', 'mail'],
  ['people', 'people'],
  ['site', 'site'],
] as const;

export default function AdminPage({ loaderData }: Route.ComponentProps) {
  const members = useRoot()!.directory.members.length;
  const open = loaderData.errors.filter((error) => !error.resolvedAt).length;
  const parts = {
    attention: (
      <Attention waiting={loaderData.waiting} errors={loaderData.errors} email={loaderData.email} />
    ),
    mail: (
      <Suspense fallback={<p className="admin-quiet">opening the mail</p>}>
        <Mail mail={loaderData.mail} email={loaderData.email} />
      </Suspense>
    ),
    people: <People />,
    site: <Site />,
  };

  return (
    <EverySetting value={loaderData.settings}>
      <Page>
        <div className="admin">
          <PageHeader
            path="/admin"
            title="Admin"
            facts={
              <>
                <Fact value={loaderData.waiting} label="waiting" />
                <Fact value={open} label={`open ${plural(open, 'error')}`} />
                <Fact value={members} label={plural(members, 'member')} />
                <Fact
                  value={loaderData.email.confirmed}
                  label={plural(loaderData.email.confirmed, 'subscriber')}
                />
              </>
            }
          >
            <nav className="jumps" aria-label="Sections">
              {PARTS.map(([id, label]) => (
                <a key={id} href={`#${id}`}>
                  {label}
                </a>
              ))}
            </nav>
          </PageHeader>
          {PARTS.map(([id, label]) => (
            <div key={id} id={id}>
              <Band title={label}>{parts[id]}</Band>
            </div>
          ))}
        </div>
      </Page>
    </EverySetting>
  );
}

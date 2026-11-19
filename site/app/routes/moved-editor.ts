import { redirect } from 'react-router';
import type { Route } from './+types/moved-editor';
import { found, modelFrom } from '../hub';

export function loader({ context, params, request }: Route.LoaderArgs) {
  const model = modelFrom(context);
  const member = found(
    params.handle ? model.memberByHandle(params.handle) : model.resolve(`/${params.alias}`).member,
  );
  const slug = new URL(request.url).searchParams.get('project');
  const project = slug
    ? model.projectsOwnedBy(member).find((owned) => owned.slug === slug)
    : undefined;
  return redirect(`${(project ?? member).path}?edit`, 301);
}

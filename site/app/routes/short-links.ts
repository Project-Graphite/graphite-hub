import { data } from 'react-router';
import type { Route } from './+types/short-links';
import { hubContext } from '../context';
import { found, modelFrom } from '../hub';
import { memberAction } from '../pages/member-page';

export function action({ context, params, request }: Route.ActionArgs) {
  return memberAction(
    context.get(hubContext),
    found(modelFrom(context).memberByHandle(params.handle)),
    request,
  );
}

export function loader() {
  throw data(null, { status: 404 });
}

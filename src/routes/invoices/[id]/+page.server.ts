import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = ({ params }) => ({
	invoice: orHttpError(() => app().invoices.get(params.id))
});

export const actions = operationActions;

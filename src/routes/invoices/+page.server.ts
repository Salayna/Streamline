import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = () => ({
	invoices: app().invoices.list(),
	clients: app().business.listClients()
});

export const actions = operationActions;

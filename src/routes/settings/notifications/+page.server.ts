import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = () => ({
	settings: app().notifications.settings(),
	status: app().notifications.status(),
	recent: app().notifications.list(15),
	today: app().dailyBrief.today()
});

export const actions = operationActions;

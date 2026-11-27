import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { firstPage } from '#lib/server/http/pagination.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

export const load: PageServerLoad = () => {
	const services = app();
	return {
		activity: firstPage((paging) => services.activity.recent(paging)),
		inbox: services.inbox.list('dashboard'),
		waiting: services.tasks.waiting(),
		focus: services.tasks.focus(),
		suggestions: services.time.suggestions(),
		awaiting: services.invoices.awaiting(),
		stages: Object.fromEntries(services.business.listBusiness().map((b) => [b.projectId, b.stage]))
	};
};

export const actions = operationActions;

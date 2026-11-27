import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { operationActions } from '#lib/server/http/operation-actions.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const load: PageServerLoad = ({ url }) => {
	const start = url.searchParams.get('start');
	return { week: app().planner.week(start && DAY.test(start) ? start : undefined) };
};

export const actions = operationActions;

import type { PageServerLoad } from './$types';
import { app } from '#lib/server/runtime.ts';
import { orHttpError } from '#lib/server/http/load.ts';

export const load: PageServerLoad = ({ params }) => ({
	view: orHttpError(() => app().business.shareView(params.token))
});

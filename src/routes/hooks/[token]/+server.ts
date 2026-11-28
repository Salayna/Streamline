import type { RequestHandler } from './$types';
import { app } from '#lib/server/runtime.ts';
import { DomainError } from '#lib/server/core/errors.ts';
import { errorResponse } from '#lib/server/http/responses.ts';
import { MAX_BODY_BYTES } from '#lib/server/modules/hooks/service.ts';

/** Public by design: the secret in the URL is the credential. Send JSON (or plain text). */
export const POST: RequestHandler = async ({ params, request }) => {
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES)
		return errorResponse(413, 'payload_too_large', 'The body is too large');
	try {
		const result = await app().hooks.receive(
			params.token,
			await request.text(),
			Object.fromEntries(request.headers)
		);
		return Response.json(result, { status: 202 });
	} catch (error) {
		if (error instanceof DomainError) return errorResponse(error.status, error.code, error.message);
		throw error;
	}
};

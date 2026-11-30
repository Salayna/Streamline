import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
	createHookSchema,
	updateHookSchema,
	type CreateHookInput,
	type UpdateHookInput
} from '#lib/shared/domain/schemas.ts';
import type { Hook } from '#lib/shared/domain/types.ts';
import type { ServiceDeps } from '../../core/deps.ts';
import {
	DomainError,
	ForbiddenError,
	InvalidInputError,
	NotFoundError
} from '../../core/errors.ts';
import { newId, now } from '../../core/ids.ts';
import type { NotificationService } from '../notifications/service.ts';
import type { HookRecord } from './repository.ts';
import { defaultBody, render, truncate } from './template.ts';

export const MAX_BODY_BYTES = 64_000;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const SIGNATURE_HEADERS = ['x-hub-signature-256', 'x-signature-256', 'x-briefline-signature'];
const DELIVERY_HEADERS = ['x-github-delivery', 'idempotency-key', 'x-request-id'];

const toHook = ({ signingSecret, ...hook }: HookRecord): Hook => ({
	...hook,
	signed: signingSecret !== null
});

export interface HookResult {
	ok: true;
	duplicate: boolean;
}

/** Inbound webhooks: external services POST JSON to /hooks/<token> and Streamline notifies you. */
export class HookService {
	#deliveries = new Map<string, number[]>();

	constructor(
		private readonly deps: ServiceDeps,
		private readonly notifications: NotificationService,
		private readonly clock: () => number = Date.now
	) {}

	list(): Hook[] {
		return this.deps.repos.hooks.list().map(toHook);
	}

	#get(id: string): HookRecord {
		const hook = this.deps.repos.hooks.find(id);
		if (!hook) throw new NotFoundError('Hook', id);
		return hook;
	}

	create(input: CreateHookInput): Hook {
		const data = createHookSchema.parse(input);
		const hook: HookRecord = {
			id: newId(),
			name: data.name,
			// shortcut: the token and signing secret are stored as plain text in the local database.
			token: randomBytes(24).toString('base64url'),
			titleTemplate: data.titleTemplate,
			bodyTemplate: data.bodyTemplate,
			urlTemplate: data.urlTemplate,
			signingSecret: data.signingSecret,
			enabled: true,
			createdAt: now(),
			lastReceivedAt: null,
			receivedCount: 0
		};
		this.deps.repos.hooks.insert(hook);
		return toHook(hook);
	}

	update(id: string, input: UpdateHookInput): Hook {
		const fields = updateHookSchema.parse(input);
		const next = { ...this.#get(id), ...fields };
		this.deps.repos.hooks.update(next);
		return toHook(next);
	}

	/** A new secret URL; the old one stops working. */
	rotate(id: string): Hook {
		const next = { ...this.#get(id), token: randomBytes(24).toString('base64url') };
		this.deps.repos.hooks.update(next);
		return toHook(next);
	}

	delete(id: string) {
		this.#get(id);
		this.deps.repos.hooks.delete(id);
	}

	#checkRate(hookId: string) {
		const cutoff = this.clock() - RATE_WINDOW_MS;
		const recent = (this.#deliveries.get(hookId) ?? []).filter((t) => t > cutoff);
		if (recent.length >= RATE_LIMIT)
			throw new DomainError('Too many deliveries; slow down', 429, 'rate_limited');
		recent.push(this.clock());
		this.#deliveries.set(hookId, recent);
	}

	#checkSignature(secret: string, rawBody: string, headers: Record<string, string>) {
		const expected = createHmac('sha256', secret).update(rawBody).digest();
		const given = SIGNATURE_HEADERS.map((name) => headers[name])
			.find(Boolean)
			?.replace(/^sha256=/i, '');
		const actual = given && /^[0-9a-f]{64}$/i.test(given) ? Buffer.from(given, 'hex') : null;
		if (!actual || !timingSafeEqual(actual, expected))
			throw new ForbiddenError('The signature is missing or wrong');
	}

	/** Handles one delivery. Unknown or disabled hooks look the same: not found. */
	async receive(
		token: string,
		rawBody: string,
		headers: Record<string, string>
	): Promise<HookResult> {
		const hook = this.deps.repos.hooks.findByToken(token);
		if (!hook || !hook.enabled) throw new NotFoundError('Hook', 'unknown');
		if (Buffer.byteLength(rawBody) > MAX_BODY_BYTES)
			throw new DomainError('The body is too large', 413, 'payload_too_large');
		if (hook.signingSecret) this.#checkSignature(hook.signingSecret, rawBody, headers);
		this.#checkRate(hook.id);

		let payload: unknown = rawBody;
		try {
			payload = rawBody.trim() ? JSON.parse(rawBody) : {};
		} catch {
			// Not JSON: the text itself is the payload.
		}
		return this.#deliver(hook, payload, headers);
	}

	async #deliver(
		hook: HookRecord,
		payload: unknown,
		headers: Record<string, string> = {}
	): Promise<HookResult> {
		// A template whose fields were all missing leaves only punctuation behind.
		const renderedTitle = render(hook.titleTemplate, payload);
		const title = truncate(/[\p{L}\p{N}]/u.test(renderedTitle) ? renderedTitle : hook.name, 100);
		const body = truncate(render(hook.bodyTemplate, payload) || defaultBody(payload), 200);
		const rendered = render(hook.urlTemplate, payload);
		const url = rendered.startsWith('/') && !rendered.startsWith('//') ? rendered : '/';
		const deliveryId = DELIVERY_HEADERS.map((name) => headers[name]).find(Boolean);

		const created = await this.notifications.notify({
			kind: 'webhook',
			title,
			body,
			url,
			dedupeKey: deliveryId ? `hook:${hook.id}:${deliveryId}` : undefined
		});
		this.deps.repos.hooks.received(hook.id, now());
		return { ok: true, duplicate: created === null };
	}

	/** Runs a hook with a sample payload, as if the service had posted it. */
	async test(id: string, payload: unknown = { message: 'A test delivery from Streamline' }) {
		if (payload === null || (typeof payload !== 'object' && typeof payload !== 'string'))
			throw new InvalidInputError('payload must be a JSON object or text');
		return this.#deliver(this.#get(id), payload);
	}
}

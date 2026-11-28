import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect, type ClientHttp2Session } from 'node:http2';
import type { ApnsConfig } from '../../config.ts';

export type ApnsEnvironment = 'sandbox' | 'production';

export interface ApnsResult {
	status: number;
	/** Apple's reason, e.g. BadDeviceToken or Unregistered; empty on success. */
	reason: string;
}

/** Sends one request to Apple; replaced in tests. */
export type ApnsTransport = (
	host: string,
	path: string,
	headers: Record<string, string>,
	body: string
) => Promise<{ status: number; body: string }>;

const HOSTS: Record<ApnsEnvironment, string> = {
	sandbox: 'api.sandbox.push.apple.com',
	production: 'api.push.apple.com'
};

const sessions = new Map<string, ClientHttp2Session>();

const http2Transport: ApnsTransport = (host, path, headers, body) =>
	new Promise((resolve, reject) => {
		let session = sessions.get(host);
		if (!session || session.closed || session.destroyed) {
			session = connect(`https://${host}`);
			session.on('error', () => sessions.delete(host));
			session.on('close', () => sessions.delete(host));
			session.unref();
			sessions.set(host, session);
		}
		const request = session.request({ ':method': 'POST', ':path': path, ...headers });
		let data = '';
		let status = 0;
		request.setEncoding('utf8');
		request.on('response', (h) => (status = Number(h[':status'])));
		request.on('data', (chunk) => (data += chunk));
		request.on('end', () => resolve({ status, body: data }));
		request.on('error', reject);
		request.setTimeout(10_000, () => request.close());
		request.end(body);
	});

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64url');

/** Apple Push Notification service over HTTP/2 with a token (.p8) key; no dependencies. */
export class ApnsClient {
	#jwt: { token: string; issuedAt: number } | null = null;

	constructor(
		private readonly config: ApnsConfig,
		private readonly transport: ApnsTransport = http2Transport,
		private readonly clock: () => number = Date.now
	) {}

	/** Apple wants a fresh token at most once an hour and at least every hour: renew at 50 minutes. */
	#token(): string {
		const now = this.clock();
		if (this.#jwt && now - this.#jwt.issuedAt < 50 * 60_000) return this.#jwt.token;
		const pem = this.config.key ?? readFileSync(this.config.keyPath!, 'utf8');
		const header = b64url(JSON.stringify({ alg: 'ES256', kid: this.config.keyId }));
		const claims = b64url(JSON.stringify({ iss: this.config.teamId, iat: Math.floor(now / 1000) }));
		const signature = sign('sha256', Buffer.from(`${header}.${claims}`), {
			key: createPrivateKey(pem),
			dsaEncoding: 'ieee-p1363'
		});
		const token = `${header}.${claims}.${b64url(signature)}`;
		this.#jwt = { token, issuedAt: now };
		return token;
	}

	async send(
		deviceToken: string,
		environment: ApnsEnvironment,
		payload: Record<string, unknown>
	): Promise<ApnsResult> {
		const { status, body } = await this.transport(
			HOSTS[environment],
			`/3/device/${deviceToken}`,
			{
				authorization: `bearer ${this.#token()}`,
				'apns-topic': this.config.topic,
				'apns-push-type': 'alert',
				'apns-priority': '10',
				'content-type': 'application/json'
			},
			JSON.stringify(payload)
		);
		let reason = '';
		if (status !== 200) {
			try {
				reason = (JSON.parse(body) as { reason?: string }).reason ?? `HTTP ${status}`;
			} catch {
				reason = `HTTP ${status}`;
			}
		}
		return { status, reason };
	}
}

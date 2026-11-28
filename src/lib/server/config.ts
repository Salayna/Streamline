import { dirname, join } from 'node:path';

/** Apple push credentials from an APNs auth key (.p8) in the developer account. */
export interface ApnsConfig {
	/** The key itself (PEM), or null when it is read from keyPath. */
	key: string | null;
	keyPath: string | null;
	keyId: string;
	teamId: string;
	/** The app's bundle id. */
	topic: string;
}

export interface ServerConfig {
	apns: ApnsConfig | null;
	databasePath: string;
	attachmentsDir: string;
	apiToken: string | null;
	anthropicApiKey: string | null;
	anthropicModel: string;
	seedDemo: boolean;
}

export function readConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
	const databasePath = env.PM_DATABASE_PATH || 'data/project-manager.db';
	const keyId = env.PM_APNS_KEY_ID;
	const teamId = env.PM_APNS_TEAM_ID;
	const key = env.PM_APNS_KEY ? env.PM_APNS_KEY.replace(/\\n/g, '\n') : null;
	const keyPath = env.PM_APNS_KEY_PATH || null;
	return {
		apns:
			keyId && teamId && (key || keyPath)
				? {
						key,
						keyPath,
						keyId,
						teamId,
						topic: env.PM_APNS_TOPIC || 'app.briefline.brieflineMobile'
					}
				: null,
		databasePath,
		attachmentsDir: env.BRIEFLINE_ATTACHMENTS_DIR || join(dirname(databasePath), 'attachments'),
		apiToken: env.PM_API_TOKEN || null,
		anthropicApiKey: env.ANTHROPIC_API_KEY || null,
		anthropicModel: env.PM_BRIEF_MODEL || 'claude-opus-5-5',
		seedDemo: env.PM_SEED_DEMO !== 'false'
	};
}

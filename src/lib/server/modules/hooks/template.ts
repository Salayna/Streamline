/** Reads a.b.0.c out of parsed JSON; anything missing is undefined. */
export function lookup(payload: unknown, path: string): unknown {
	let current: unknown = payload;
	for (const part of path.split('.')) {
		if (current === null || typeof current !== 'object') return undefined;
		current = (current as Record<string, unknown>)[part];
	}
	return current;
}

const asText = (value: unknown): string => {
	if (value === undefined || value === null) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return JSON.stringify(value);
};

/** Fills {{path}} placeholders from the payload; a missing field becomes an empty string. */
export function render(template: string, payload: unknown): string {
	return template
		.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, path: string) => asText(lookup(payload, path)))
		.trim();
}

const BODY_FIELDS = ['message', 'text', 'summary', 'title', 'description', 'body', 'content'];

/** What to show when the hook has no body template: the first obvious text field, else the JSON. */
export function defaultBody(payload: unknown): string {
	if (typeof payload === 'string') return payload;
	for (const field of BODY_FIELDS) {
		const value = lookup(payload, field);
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return asText(payload);
}

export const truncate = (text: string, max: number) =>
	text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

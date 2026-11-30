export type Intent =
	| { type: 'greet' }
	| { type: 'now' }
	| { type: 'next' }
	| { type: 'brief'; kind: 'morning' | 'evening' }
	| { type: 'needs' }
	| { type: 'waiting' }
	| { type: 'unpaid' }
	| { type: 'start'; key: string | null }
	| { type: 'stop' }
	| { type: 'log'; key: string; minutes: number }
	| { type: 'accept'; key: string }
	| { type: 'logthis' }
	| { type: 'week' }
	| { type: 'unknown' };

const strip = (text: string) =>
	text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').trim();

const KEY = /\b([a-z]{2,6}-e?\d+)\b/i;

/** "30", "30 min", "1.5h", "2 heures" in minutes; null when there is no number. */
function minutesIn(text: string): number | null {
	const match = text.match(
		/(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hour|hours|heure|heures|m|min|mins|minute|minutes)?\b/
	);
	if (!match) return null;
	const value = Number(match[1].replace(',', '.'));
	return /^h/.test(match[2] ?? '') ? Math.round(value * 60) : Math.round(value);
}

/**
 * Reads what the user typed or tapped. Rules, not a language model: English and French keywords for
 * the things Streamline can do. Anything else is "unknown" and is left for an agent to answer.
 */
export function parseIntent(raw: string): Intent {
	const text = strip(raw);
	const key = raw.match(KEY)?.[1].toUpperCase() ?? null;
	const withoutKey = text.replace(KEY, ' ');
	// Keyword guesses only for short requests: a long sentence that mentions "invoices" is not a question about them.
	const short = text.split(/\s+/).length <= 7;
	const has = (pattern: RegExp) => short && pattern.test(text);

	if (key && /^(accept|accepte)\b/.test(text)) return { type: 'accept', key };
	if (key && /\b(log|logue|enregistre|ajoute)\b/.test(text)) {
		const minutes = minutesIn(withoutKey.replace(/\b(log|logue|enregistre|ajoute)\b/, ' '));
		if (minutes) return { type: 'log', key, minutes };
	}
	if (
		/\b(start|begin|resume|demarre|demarrer|lance|commence)\b/.test(text) &&
		!/start with|start my day|where.*start|par quoi/.test(text)
	)
		return { type: 'start', key };
	if (/^(stop|pause|arrete|arreter|fini|terminer|finish)\b/.test(text)) return { type: 'stop' };
	if (short && !key && /\blog\b/.test(text)) return { type: 'logthis' };
	if (has(/(to log|unlogged|log this|worth logging|a logger|a enregistrer|suggestions?)/))
		return { type: 'logthis' };
	if (has(/\b(week|semaine|calendar|calendrier|agenda|planned|planifie)\b/))
		return { type: 'week' };
	if (has(/(unpaid|invoice|facture|impaye|owe|quote|devis)/)) return { type: 'unpaid' };
	if (has(/(waiting on (others|client|them)|on others|en attente|chez le client|le client)/))
		return { type: 'waiting' };
	if (
		has(
			/(need(s)? me|need(s)? you|waiting on me|waiting on you|blocked|attend(s)? moi|besoin de moi|bloque|a faire de mon cote)/
		)
	)
		return { type: 'needs' };
	if (
		has(
			/\b(brief|briefing|summary|recap|wrap|bilan|resume|morning|matin|evening|soir|plan my day|my day|ma journee)\b/
		)
	)
		return { type: 'brief', kind: /(evening|soir|wrap|bilan)/.test(text) ? 'evening' : 'morning' };
	if (
		/^(next|another|another one|not this one|skip|suivant|autre|pas celle ci|pas celui ci)\b/.test(
			text
		)
	)
		return { type: 'next' };
	if (
		has(
			/(what should i|what do i|what now|\bnow\b|focus|where (do i|to) start|start with|quoi faire|maintenant|priorite|par quoi|what s next|what next)/
		)
	)
		return { type: 'now' };
	if (
		/^(hi|hello|hey|yo|salut|bonjour|bonsoir|coucou|help|aide|what can you do|que peux)/.test(text)
	)
		return { type: 'greet' };
	return { type: 'unknown' };
}

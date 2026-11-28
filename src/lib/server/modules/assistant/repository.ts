import type { ChatAction, ChatLink, ChatMessage } from '#lib/shared/domain/types.ts';
import { all, fromJson, one, run, toJson, type Db } from '../../db/connection.ts';

interface Row {
	id: string;
	role: string;
	kind: string;
	text: string;
	actions: string;
	links: string;
	handled: number;
	created_at: string;
}

const toMessage = (row: Row): ChatMessage => ({
	id: row.id,
	role: row.role === 'user' ? 'user' : 'assistant',
	kind: row.kind as ChatMessage['kind'],
	text: row.text,
	actions: fromJson<ChatAction[]>(row.actions, []),
	links: fromJson<ChatLink[]>(row.links, []),
	createdAt: row.created_at
});

export class AssistantRepository {
	constructor(private readonly db: Db) {}

	insert(message: ChatMessage, handled = true) {
		run(
			this.db,
			`INSERT INTO chat_messages (id, role, kind, text, actions, links, handled, created_at)
			 VALUES (:id, :role, :kind, :text, :actions, :links, :handled, :createdAt)`,
			{
				id: message.id,
				role: message.role,
				kind: message.kind,
				text: message.text,
				actions: toJson(message.actions),
				links: toJson(message.links),
				handled: handled ? 1 : 0,
				createdAt: message.createdAt
			}
		);
	}

	/** The newest messages, oldest first. */
	recent(limit: number): ChatMessage[] {
		return all<Row>(
			this.db,
			'SELECT * FROM (SELECT *, rowid AS rid FROM chat_messages ORDER BY created_at DESC, rowid DESC LIMIT :limit) ORDER BY created_at, rid',
			{ limit }
		).map(toMessage);
	}

	find(id: string): (ChatMessage & { handled: boolean }) | undefined {
		const row = one<Row>(this.db, 'SELECT * FROM chat_messages WHERE id = :id', { id });
		return row && { ...toMessage(row), handled: row.handled !== 0 };
	}

	/** User messages nothing could answer yet, oldest first. */
	unhandled(): ChatMessage[] {
		return all<Row>(
			this.db,
			"SELECT * FROM chat_messages WHERE role = 'user' AND handled = 0 ORDER BY created_at, rowid"
		).map(toMessage);
	}

	markHandled(id: string) {
		run(this.db, 'UPDATE chat_messages SET handled = 1 WHERE id = :id', { id });
	}

	clear() {
		run(this.db, 'DELETE FROM chat_messages');
	}
}

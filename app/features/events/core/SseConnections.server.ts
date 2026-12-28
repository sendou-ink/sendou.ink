interface SseConnection {
	userId: number;
	setTopics: (topics: string[]) => void;
}

declare global {
	var __sseConnections: Map<string, SseConnection> | undefined;
}

// on globalThis so open streams survive the dev server re-evaluating this module
globalThis.__sseConnections ??= new Map();
const connections = globalThis.__sseConnections;

/** Registers a live SSE connection so its topic set can be addressed by connection id. */
export function register(connectionId: string, connection: SseConnection) {
	connections.set(connectionId, connection);
}

export function unregister(connectionId: string) {
	connections.delete(connectionId);
}

export function isOwnedBy(connectionId: string, userId: number): boolean {
	return connections.get(connectionId)?.userId === userId;
}

export function replaceTopics(
	connectionId: string,
	userId: number,
	topics: string[],
): boolean {
	const connection = connections.get(connectionId);
	if (!connection || connection.userId !== userId) return false;

	connection.setTopics(topics);
	return true;
}

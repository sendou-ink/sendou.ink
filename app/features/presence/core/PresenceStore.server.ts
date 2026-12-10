/**
 * In-memory presence of the users who have the site open (or did a moment ago), fed by their
 * event stream connections and activity pings. Nothing is written to the database: the choice is
 * read once when a connection opens, so a status is computed without a read. Each change reports
 * the users whose effective status changed, the ones others need to hear about. A sweep, run on an
 * interval by `PresenceEvents`, moves users to idle and, once their grace period ends, offline.
 */
import type { PresenceChoice, PresenceStatus } from "../presence-types";
import * as Presence from "./Presence";

interface PresenceEntry extends Presence.PresenceState {
	/** Effective status as last computed, to tell when it changes. */
	status: PresenceStatus;
}

export interface PresenceChange {
	userId: number;
	status: PresenceStatus;
}

declare global {
	var __presenceEntries: Map<number, PresenceEntry> | undefined;
}

// on globalThis so presence survives the dev server re-evaluating this module, like the connections it mirrors
globalThis.__presenceEntries ??= new Map();
const entries = globalThis.__presenceEntries;

/** Registers an opened connection of the user. `choice` is their saved choice, read as the connection opened. */
export function connect(
	userId: number,
	choice: PresenceChoice,
	now = Date.now(),
): PresenceChange | null {
	let entry = entries.get(userId);
	if (!entry) {
		entry = {
			connectionCount: 0,
			lastActivityAt: now,
			offlineAt: null,
			choice,
			status: "OFFLINE",
		};
		entries.set(userId, entry);
	}

	entry.connectionCount++;
	entry.offlineAt = null;
	entry.choice = choice;

	return update(userId, entry, now);
}

/** Registers a closed connection of the user. Their last one closing starts the grace period before they go offline. */
export function disconnect(
	userId: number,
	now = Date.now(),
): PresenceChange | null {
	const entry = entries.get(userId);
	if (!entry || entry.connectionCount === 0) return null;

	entry.connectionCount--;
	if (entry.connectionCount === 0) {
		entry.offlineAt = Presence.offlineAtAfterClose(now);
	}

	return update(userId, entry, now);
}

/** Registers input from the user on a visible tab. Ignored while they have no connection registered. */
export function recordActivity(
	userId: number,
	now = Date.now(),
): PresenceChange | null {
	const entry = entries.get(userId);
	if (!entry) return null;

	entry.lastActivityAt = Math.max(entry.lastActivityAt, now);

	return update(userId, entry, now);
}

/**
 * Registers the user picking a new choice, which counts as activity too. Ignored while they have no
 * connection registered: their next connection reads the saved choice.
 */
export function setChoice(
	userId: number,
	choice: PresenceChoice,
	now = Date.now(),
): PresenceChange | null {
	const entry = entries.get(userId);
	if (!entry) return null;

	entry.choice = choice;
	entry.lastActivityAt = Math.max(entry.lastActivityAt, now);

	return update(userId, entry, now);
}

/** The status others currently see for the user. */
export function statusOf(userId: number): PresenceStatus {
	return entries.get(userId)?.status ?? "OFFLINE";
}

/** The user's status along with their choice, for their own eyes. `null` while they don't have the site open. */
export function ownPresenceOf(
	userId: number,
): { status: PresenceStatus; choice: PresenceChoice } | null {
	const entry = entries.get(userId);
	if (!entry) return null;

	return { status: entry.status, choice: entry.choice };
}

/**
 * Recomputes every user's status, moving them to idle or offline as time passes, and forgets the
 * users who went offline.
 */
export function sweep(now = Date.now()): PresenceChange[] {
	const changes: PresenceChange[] = [];

	for (const [userId, entry] of entries) {
		const change = update(userId, entry, now);
		if (change) changes.push(change);

		if (!Presence.isPresent(entry, now)) {
			entries.delete(userId);
		}
	}

	return changes;
}

/** Forgets every user, so a test doesn't see the users of the one before it present. */
export function clear() {
	entries.clear();
}

function update(
	userId: number,
	entry: PresenceEntry,
	now: number,
): PresenceChange | null {
	const previous = entry.status;
	entry.status = Presence.effectiveStatus(entry, now);

	return changeFrom(userId, previous, entry.status);
}

function changeFrom(
	userId: number,
	previous: PresenceStatus,
	status: PresenceStatus,
): PresenceChange | null {
	return previous === status ? null : { userId, status };
}

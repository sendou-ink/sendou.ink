/**
 * Counts of things per day (`DailyCounter`), such as page views per route. Counting happens in memory, so that it is
 * cheap enough for every page view, and `flush` adds the counts to the database: every 10 minutes, and as the server shuts down.
 *
 * `incrementUnique` counts distinct users: the users already counted that day are kept in `DailyCounterVisitor` as
 * hashes, so a user is counted once a day across flushes and server restarts.
 */
import { createHash } from "node:crypto";
import { ServerConfig } from "~/config.server";
import * as DailyCounterRepository from "../DailyCounterRepository.server";

type PendingCount = { day: string; key: string; count: number };
type PendingVisitor = { day: string; key: string; visitorHash: string };

let pendingCounts = new Map<string, PendingCount>();
let pendingVisitors = new Map<string, PendingVisitor>();

/** Adds one to the counter `key` of the day (the running UTC one by default). */
export function increment(key: string, day = Temporal.Now.plainDateISO("UTC")) {
	addCount(pendingCounts, {
		day: day.toString(),
		key,
		count: 1,
	});
}

/** Counts the user towards the counter `key` of the day (the running UTC one by default), unless they were already counted that day. */
export function incrementUnique(
	key: string,
	userId: number,
	date = Temporal.Now.plainDateISO("UTC"),
) {
	const day = date.toString();
	addVisitor(pendingVisitors, {
		day,
		key,
		visitorHash: visitorHash(day, userId),
	});
}

/** Adds the counts gathered in memory since the last flush to the database. On failure they are kept for the next flush. */
export async function flush() {
	const counts = pendingCounts;
	const visitors = pendingVisitors;
	pendingCounts = new Map();
	pendingVisitors = new Map();

	try {
		await DailyCounterRepository.add({
			counts: Array.from(counts.values()),
			visitors: Array.from(visitors.values()),
		});
	} catch (error) {
		// the transaction rolled back, so putting them back can't count anything twice
		for (const count of counts.values()) addCount(pendingCounts, count);
		for (const visitor of visitors.values()) {
			addVisitor(pendingVisitors, visitor);
		}

		throw error;
	}
}

function addCount(target: Map<string, PendingCount>, count: PendingCount) {
	const id = `${count.day}\n${count.key}`;
	const existing = target.get(id);
	if (existing) existing.count += count.count;
	else target.set(id, { ...count });
}

function addVisitor(
	target: Map<string, PendingVisitor>,
	visitor: PendingVisitor,
) {
	target.set(`${visitor.day}\n${visitor.key}\n${visitor.visitorHash}`, visitor);
}

function visitorHash(day: string, userId: number) {
	return createHash("sha256")
		.update(`${day}:${userId}:${ServerConfig.sessionSecret}`)
		.digest("base64url")
		.slice(0, 22);
}

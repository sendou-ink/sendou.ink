import { afterAll, afterEach, vi } from "vitest";
import {
	isDatabaseDirty,
	isDatabaseQueried,
	markDatabaseUnqueried,
} from "~/db/write-tracker";
import { readTemporalNowFromDate } from "~/utils/clock-test-utils";
import { compareTemporalByValue } from "~/utils/temporal-equality-test-utils";

readTemporalNowFromDate();
compareTemporalByValue();

// wipes the database after any test that wrote to it and drops the in-process state read from it;
// the dynamic imports keep tests that never touch the database from opening the connection
afterEach(async () => {
	if (!isDatabaseDirty() && !isDatabaseQueried()) return;

	const { dbReset, refreshCaches, cache } = await databaseTeardown();

	if (isDatabaseDirty()) await dbReset();

	await refreshCaches();
	// refreshing warms lazy caches from the wiped database, the next test's writes would find them stale
	cache.clear();
	markDatabaseUnqueried();
}, 30_000);

// the unit project runs many files in one worker, so a file's fake timers and stubbed envs would outlive it
// (`unstubEnvs` only resets them before the next test, which is after the next file's imports)
afterAll(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

// avoids a "Cannot find module '@aws-sdk/core/dist-es/submodules/client/index'" error, delete if tests pass without

vi.mock("@aws-sdk/client-s3", () => ({
	S3: vi.fn(() => ({})),
}));

let teardownModules: ReturnType<typeof importTeardownModules> | undefined;

// an `import()` asks Vitest's main process about the module every time, loaded or not
function databaseTeardown() {
	teardownModules ??= importTeardownModules();

	return teardownModules;
}

async function importTeardownModules() {
	const { dbReset } = await import("~/db/reset");
	const { refreshCaches } = await import(
		"~/features/api-private/core/refresh-caches.server"
	);
	const { cache } = await import("~/utils/cache.server");

	return { dbReset, refreshCaches, cache };
}

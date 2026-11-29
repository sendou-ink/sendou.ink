import { DatabaseSync } from "node:sqlite";

const BYTES_IN_MB = 1024 * 1024;

/** Under this the rewrite costs far more than it reclaims, so it is not worth the slower start. */
const MINIMUM_FREELIST_BYTES = 200 * BYTES_IN_MB;

try {
	process.loadEnvFile();
} catch {
	// .env is optional; in production DB_PATH comes from the host environment
}

/**
 * Rewrites the database file to reclaim fragmentation, mostly left behind by migrations that
 * rewrite a big table or drop a wide column or a large index (ordinary traffic keeps the freelist
 * in single digit MB, so most starts this skips). Runs before the server starts listening because
 * `node:sqlite` is synchronous: inside the server a VACUUM of the ~2GB production database froze
 * the event loop for 90 seconds until the host restarted the instance. Best-effort: a failure is
 * logged and never blocks the server from starting.
 */
function main() {
	const dbPath = process.env.DB_PATH;
	if (!dbPath) {
		throw new Error("DB_PATH is not set");
	}

	const database = new DatabaseSync(dbPath);
	try {
		vacuumIfFragmented(database, dbPath);
	} finally {
		database.close();
	}
}

function vacuumIfFragmented(database: DatabaseSync, dbPath: string) {
	database.exec("PRAGMA journal_mode = WAL");
	database.exec("PRAGMA busy_timeout = 5000");

	const freelistBytes = pragmaBytes(database, "freelist_count");
	if (freelistBytes < MINIMUM_FREELIST_BYTES) {
		log(
			`Skipping VACUUM, only ${inMb(freelistBytes)}MB of ${dbPath} is reclaimable`,
		);
		return;
	}

	const sizeBefore = pragmaBytes(database, "page_count");
	const startTime = performance.now();

	database.exec("VACUUM");
	database.exec("PRAGMA wal_checkpoint(TRUNCATE)");

	const sizeAfter = pragmaBytes(database, "page_count");

	log(
		`VACUUM reclaimed ${inMb(sizeBefore - sizeAfter)}MB (${inMb(sizeBefore)}MB -> ${inMb(sizeAfter)}MB) in ${Math.round(performance.now() - startTime)}ms`,
	);
}

function pragmaBytes(
	database: DatabaseSync,
	pagesPragma: "freelist_count" | "page_count",
) {
	const row = database
		.prepare(
			`select (select * from pragma_${pagesPragma}()) as pages, (select * from pragma_page_size()) as page_size`,
		)
		.get() as { pages: number; page_size: number };

	return row.pages * row.page_size;
}

function inMb(bytes: number) {
	return Math.round((bytes / BYTES_IN_MB) * 10) / 10;
}

function log(message: string) {
	// biome-ignore lint/suspicious/noConsole: CLI script output
	console.log(message);
}

try {
	main();
} catch (error) {
	// biome-ignore lint/suspicious/noConsole: CLI script output
	console.error("VACUUM failed, starting the server without it", error);
}

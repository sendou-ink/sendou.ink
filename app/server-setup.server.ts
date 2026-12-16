/** Runs once per server start: cron routines, shutdown on deploy signals, process level error logging. */
import cron from "node-cron";
import { ServerConfig } from "~/config.server";
import * as DailyCounters from "~/features/analytics/core/DailyCounters.server";
import * as PresenceEvents from "~/features/presence/core/PresenceEvents.server";
import * as ServerShutdown from "~/modules/server-shutdown/ServerShutdown.server";
import {
	daily,
	dailyAt15,
	everyHourAt00,
	everyHourAt30,
	everyTenMinutes,
	everyTwoMinutes,
} from "./routines/list.server";
import { IS_E2E_TEST_RUN } from "./utils/e2e";
import { logger } from "./utils/logger";

declare global {
	var appStartSignal: undefined | true;
}

if (!global.appStartSignal && ServerConfig.isProduction && !IS_E2E_TEST_RUN) {
	global.appStartSignal = true;

	cron.schedule("0 */1 * * *", async () => {
		for (const routine of everyHourAt00) {
			await routine.run();
		}
	});

	cron.schedule("30 */1 * * *", async () => {
		for (const routine of everyHourAt30) {
			await routine.run();
		}
	});

	// 4:00 AM UTC
	cron.schedule("0 4 * * *", async () => {
		for (const routine of daily) {
			await routine.run();
		}
	});

	cron.schedule(
		"0 15 * * *",
		async () => {
			for (const routine of dailyAt15) {
				await routine.run();
			}
		},
		{ timezone: "UTC" },
	);

	cron.schedule("*/10 * * * *", async () => {
		for (const routine of everyTenMinutes) {
			await routine.run();
		}
	});

	cron.schedule("*/2 * * * *", async () => {
		for (const routine of everyTwoMinutes) {
			await routine.run();
		}
	});
}

// the stream sync runs every few minutes and only in production, so start out with who is live now
PresenceEvents.refreshStreaming().catch((error) =>
	logger.error("Failed to load who is live on stream", error),
);

// a deploy's SIGTERM would otherwise wait on the never-ending event streams
ServerShutdown.exitOnSignals();

// a deploy would otherwise lose the counts gathered since the last flush
ServerShutdown.onShutdown(() => {
	DailyCounters.flush().catch((error) =>
		logger.error("Failed to flush the daily counters", error),
	);
});

process.on("unhandledRejection", (reason: string, p: Promise<unknown>) => {
	logger.error("Unhandled Rejection at:", p, "reason:", reason);
});

process.on("uncaughtException", (error) => {
	logger.error("Uncaught Exception:", error);
	process.exit(1);
});

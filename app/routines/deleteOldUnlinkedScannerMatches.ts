import * as ScannerIngestRepository from "../features/scanner-ingest/ScannerIngestRepository.server";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

/** Long after its game was played, a match that never linked won't anymore. */
const UNLINKED_RETENTION_DAYS = 30;

export const DeleteOldUnlinkedScannerMatchesRoutine = new Routine({
	name: "DeleteOldUnlinkedScannerMatches",
	func: async () => {
		const { numDeletedRows } =
			await ScannerIngestRepository.deleteUnlinkedMatchesCreatedBefore(
				Temporal.Now.instant().subtract({
					hours: 24 * UNLINKED_RETENTION_DAYS,
				}),
			);

		logger.info(`Deleted ${numDeletedRows} old unlinked scanner matches`);
	},
});

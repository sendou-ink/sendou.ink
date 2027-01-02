import * as AvailabilityRepository from "../features/availability/AvailabilityRepository.server";
import { AVAILABILITY } from "../features/availability/availability-constants";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

export const DeleteOldAvailabilityRoutine = new Routine({
	name: "DeleteOldAvailability",
	func: async () => {
		const cutOff = Temporal.Now.zonedDateTimeISO("UTC")
			.subtract({ months: AVAILABILITY.RETENTION_MONTHS })
			.toInstant();

		// weeks are indexed by their start, so a week that ended long enough ago
		// is one that started a week further back than that
		const { numDeletedRows } =
			await AvailabilityRepository.deleteWeeksStartedBefore(
				cutOff.subtract({ hours: 7 * 24 }),
			);

		const { numDeletedRows: deletedTeamEvents } =
			await AvailabilityRepository.deleteTeamEventsEndedBefore(cutOff);

		logger.info(
			`Deleted ${numDeletedRows} old availability weeks and ${deletedTeamEvents} old team events`,
		);
	},
});

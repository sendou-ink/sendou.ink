import * as ChatSystemMessage from "../features/chat/ChatSystemMessage.server";
import { notify } from "../features/notifications/core/notify.server";
import * as TournamentRepository from "../features/tournament/TournamentRepository.server";
import { TOURNAMENT } from "../features/tournament/tournament-constants";
import { tournamentDataCached } from "../features/tournament-bracket/core/Tournament.server";
import { latest } from "../utils/dates";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

const RUN_INTERVAL_MINUTES = 2;
const MAX_CATCH_UP_MINUTES = 5 * RUN_INTERVAL_MINUTES;

let checkInsNotifiedUntil: Temporal.Instant | null = null;

export const NotifyCheckInStartRoutine = new Routine({
	name: "NotifyCheckInStart",
	func: async () => {
		// rounded down to the run's slot so a run starting late doesn't skip or repeat check-ins
		const checkInOpenedUntil = Temporal.Now.instant().round({
			smallestUnit: "minute",
			roundingIncrement: RUN_INTERVAL_MINUTES,
			roundingMode: "floor",
		});
		const checkInOpenedAfter = latest(
			checkInsNotifiedUntil ??
				checkInOpenedUntil.subtract({ minutes: RUN_INTERVAL_MINUTES }),
			checkInOpenedUntil.subtract({ minutes: MAX_CATCH_UP_MINUTES }),
		);
		if (Temporal.Instant.compare(checkInOpenedAfter, checkInOpenedUntil) >= 0) {
			return;
		}

		checkInsNotifiedUntil = checkInOpenedUntil;

		const tournaments = await TournamentRepository.findAllBetweenTwoTimestamps({
			startTime: checkInOpenedAfter.add(TOURNAMENT.REGULAR_CHECK_IN_WINDOW),
			endTime: checkInOpenedUntil.add(TOURNAMENT.REGULAR_CHECK_IN_WINDOW),
		});

		for (const { tournamentId } of tournaments) {
			const tournament = await tournamentDataCached(tournamentId!);

			if (tournament.ctx.settings.isTest || tournament.ctx.settings.isDraft) {
				continue;
			}

			logger.info(
				`Notifying check-in start for tournament ${tournament.ctx.id}`,
			);
			const memberUserIds = tournament.ctx.teams.flatMap(
				(team) => team.memberUserIds,
			);
			await notify({
				notification: {
					type: "TO_CHECK_IN_OPENED",
					meta: {
						tournamentId: tournament.ctx.id,
						tournamentName: tournament.ctx.name,
					},
					pictureUrl: tournament.ctx.logoUrl,
				},
				userIds: memberUserIds.concat(
					tournament.ctx.staff.map((staff) => staff.id),
				),
			});
			// so the header check-in reminder appears without waiting for a navigation
			ChatSystemMessage.notifyStatusChanged(memberUserIds);
		}
	},
});

/** @internal */
export function resetCheckInsNotifiedUntil() {
	checkInsNotifiedUntil = null;
}

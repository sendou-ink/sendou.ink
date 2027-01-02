import * as VoiceRepository from "../features/voice/VoiceRepository.server";
import { Routine } from "./routine.server";

const SESSION_RETENTION_DAYS = 180;
const ERROR_RETENTION_DAYS = 90;

export const DeleteOldVoiceTelemetryRoutine = new Routine({
	name: "DeleteOldVoiceTelemetry",
	func: async () => {
		await VoiceRepository.deleteOlderThan({
			sessionsBefore: Temporal.Now.instant().subtract({
				hours: 24 * SESSION_RETENTION_DAYS,
			}),
			errorsBefore: Temporal.Now.instant().subtract({
				hours: 24 * ERROR_RETENTION_DAYS,
			}),
		});
	},
});

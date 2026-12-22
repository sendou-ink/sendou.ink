"use server";

import { reload } from "@solidjs/web";
import * as v from "valibot";
import { defineMutation } from "~/form/mutation.server";
import * as VoiceAvailability from "../core/VoiceAvailability.server";
import * as VoiceRepository from "../VoiceRepository.server";
import { voiceFeatureKillSwitchSchema } from "../voice-schemas";
import { requireVoiceDashboardAccess } from "../voice-utils.server";
import * as queries from "./voice-dashboard-queries";

/** Turns voice off for everyone or back on. People already in a call stay in it. */
export const setVoiceDisabled = defineMutation(
	v.boolean(),
	async (isDisabled) => {
		requireVoiceDashboardAccess();

		await VoiceRepository.updateSettings({ isDisabled });
		VoiceAvailability.clearCache();

		return reload({ revalidate: [queries.voiceDashboard.key] });
	},
);

/** Turns the voice of one feature off or back on. */
export const setVoiceFeatureDisabled = defineMutation(
	voiceFeatureKillSwitchSchema,
	async ({ feature, isDisabled }) => {
		requireVoiceDashboardAccess();

		await VoiceRepository.updateSettings({ feature, isDisabled });
		VoiceAvailability.clearCache();

		return reload({ revalidate: [queries.voiceDashboard.key] });
	},
);

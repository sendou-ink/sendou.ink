import * as v from "valibot";
import type { UserMapModePreferences } from "~/db/tables-json";
import {
	checkboxGroup,
	customField,
	radioGroup,
	weaponPool,
} from "~/form/fields";
import { languagesUnified } from "~/modules/i18n/config";
import { modeShort, noDuplicates, stageId } from "~/utils/schema";
import {
	AMOUNT_OF_MAPS_IN_POOL_PER_MODE,
	MATCH_PROFILE_WEAPON_POOL_MAX_SIZE,
} from "../match-profile/match-profile-constants";

export const LANGUAGE_OPTIONS = languagesUnified.map((lang) => ({
	label: () => lang.name,
	value: lang.code,
}));

const preferenceSchema = v.optional(v.picklist(["AVOID", "PREFER"]));

export const mapModePreferencesValueSchema = v.pipe(
	v.object({
		modes: v.pipe(
			v.array(v.object({ mode: modeShort, preference: preferenceSchema })),
			v.check((modes) => noDuplicates(modes.map(({ mode }) => mode))),
		),
		pool: v.pipe(
			v.array(
				v.object({
					stages: v.pipe(
						v.array(stageId),
						v.maxLength(AMOUNT_OF_MAPS_IN_POOL_PER_MODE),
						v.check((stages) => noDuplicates(stages)),
					),
					mode: modeShort,
				}),
			),
			v.check((pool) => noDuplicates(pool.map(({ mode }) => mode))),
		),
	}),
	// avoided modes' pools stay in client state (restorable on un-avoid) but must not persist
	v.transform((val) => ({
		...val,
		pool: val.pool.filter((pool) => {
			const mp = val.modes.find((m) => m.mode === pool.mode);
			return mp?.preference !== "AVOID";
		}),
	})),
);

export const updateMatchProfileSchema = v.object({
	mapModePreferences: customField(
		{ initialValue: { modes: [], pool: [] } satisfies UserMapModePreferences },
		mapModePreferencesValueSchema,
	),
	weaponPool: weaponPool({
		label: "labels.weaponPool",
		maxCount: MATCH_PROFILE_WEAPON_POOL_MAX_SIZE,
	}),
	vc: radioGroup({
		label: "labels.voiceChat",
		items: [
			{ label: "options.voiceChat.yes", value: "YES" },
			{ label: "options.voiceChat.no", value: "NO" },
			{ label: "options.voiceChat.listenOnly", value: "LISTEN_ONLY" },
		],
	}),
	languages: checkboxGroup({
		label: "labels.languages",
		items: LANGUAGE_OPTIONS,
	}),
});

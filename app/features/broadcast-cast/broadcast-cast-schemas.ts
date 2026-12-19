import * as v from "valibot";
import {
	BROADCAST_ADVANCES,
	BROADCAST_INK_COLORS,
	BROADCAST_MUSIC_MAX_TRACKS,
	BROADCAST_MUSIC_TITLE_MAX_LENGTH,
	BROADCAST_TRANSITIONS,
} from "~/features/broadcast/broadcast-constants";
import {
	broadcastParamsSchema,
	broadcastThemeSchema,
} from "~/features/broadcast/broadcast-schemas";
import { CLIP_MOMENTS } from "~/features/scanner/core/clips/moments";
import {
	array,
	fieldset,
	hidden,
	idConstant,
	numberField,
	selectDynamicOptional,
	textFieldOptional,
	toggle,
	userSearch,
} from "~/form/fields";
import { coerceNumber, id, preprocess, safeJSONParse } from "~/utils/schema";
import {
	BROADCAST_CLIP_MAX_DURATION_MS,
	BROADCAST_HEADLINE_MAX_LENGTH,
	BROADCAST_MAX_CASTERS,
	BROADCAST_NOW_PLAYING_MAX_LENGTH,
	BROADCAST_OBS_INPUT_NAME_MAX_LENGTH,
	BROADCAST_OBS_PASSWORD_MAX_LENGTH,
	BROADCAST_SCENE_DURATIONS_MS,
	BROADCAST_SCENES,
	BROADCAST_TEAM_SHOWCASES,
	BROADCAST_VDO_NINJA_URL_MAX_LENGTH,
} from "./broadcast-cast-constants";
import { isVdoNinjaViewUrl } from "./broadcast-cast-utils";

const nonNegativeInteger = v.pipe(coerceNumber(), v.integer(), v.minValue(0));
const scene = v.picklist(BROADCAST_SCENES);
const transition = v.picklist(BROADCAST_TRANSITIONS);
const clip = preprocess(
	safeJSONParse,
	v.object({
		id: v.pipe(v.string(), v.minLength(1), v.maxLength(100)),
		durationMs: v.pipe(
			v.number(),
			v.integer(),
			v.minValue(1),
			v.maxValue(BROADCAST_CLIP_MAX_DURATION_MS),
		),
		kills: v.pipe(v.number(), v.integer(), v.minValue(0)),
		moments: v.pipe(
			v.array(v.picklist(CLIP_MOMENTS)),
			v.minLength(1),
			v.maxLength(CLIP_MOMENTS.length),
		),
	}),
);
const durationMs = v.pipe(
	coerceNumber(),
	v.picklist(
		Object.values(BROADCAST_SCENE_DURATIONS_MS).flatMap(
			(durations) => durations.optionsMs,
		),
	),
);
const volume = v.pipe(
	coerceNumber(),
	v.integer(),
	v.minValue(0),
	v.maxValue(100),
);
const musicTrackId = v.pipe(v.string(), v.regex(/^[0-9a-f]{32}$/));
const musicText = (maxLength: number) =>
	v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(maxLength));
const musicTracks = preprocess(
	safeJSONParse,
	v.pipe(
		v.array(
			v.object({
				id: musicTrackId,
				durationMs: v.pipe(
					v.number(),
					v.integer(),
					v.minValue(1_000),
					v.maxValue(24 * 60 * 60_000),
				),
				title: musicText(BROADCAST_MUSIC_TITLE_MAX_LENGTH),
				artist: v.nullable(musicText(BROADCAST_MUSIC_TITLE_MAX_LENGTH)),
			}),
		),
		v.minLength(1),
		v.maxLength(BROADCAST_MUSIC_MAX_TRACKS),
	),
);

/** The cast channel a dashboard mutation acts on, by its tournament and slug. */
const castChannelInput = <TEntries extends v.ObjectEntries>(
	entries: TEntries,
) =>
	v.object({
		tournamentId: id,
		channel: broadcastParamsSchema.entries.channel,
		...entries,
	});

/** The hidden fields of a dashboard form naming its cast channel. */
const castChannelFields = () => ({
	tournamentId: idConstant(),
	channel: hidden(broadcastParamsSchema.entries.channel),
});

export const broadcastHeadlineFormSchema = v.object({
	...castChannelFields(),
	headline: textFieldOptional({
		label: "labels.broadcastHeadline",
		maxLength: BROADCAST_HEADLINE_MAX_LENGTH,
	}),
});

export const broadcastNowPlayingFormSchema = v.object({
	...castChannelFields(),
	nowPlaying: textFieldOptional({
		label: "labels.broadcastNowPlaying",
		placeholder: "placeholders.broadcastNowPlaying",
		maxLength: BROADCAST_NOW_PLAYING_MAX_LENGTH,
	}),
});

export const broadcastCastersFormSchema = v.object({
	...castChannelFields(),
	casters: array({
		label: "labels.broadcastCasters",
		max: BROADCAST_MAX_CASTERS,
		field: fieldset({
			fields: v.object({
				userId: userSearch({ label: "labels.user" }),
				vdoNinjaUrl: textFieldOptional({
					label: "labels.broadcastVdoNinjaUrl",
					placeholder: "placeholders.broadcastVdoNinjaUrl",
					maxLength: BROADCAST_VDO_NINJA_URL_MAX_LENGTH,
					validate: {
						func: isVdoNinjaViewUrl,
						message: "forms:errors.invalidVdoNinjaUrl",
					},
				}),
				isAudioOnly: toggle({
					label: "labels.broadcastCasterAudioOnly",
				}),
			}),
		}),
	}),
});

export const broadcastObsAudioFormSchema = v.object({
	...castChannelFields(),
	port: numberField({
		label: "labels.broadcastObsPort",
		bottomText: "bottomTexts.broadcastObsPort",
		min: 1,
		max: 65_535,
	}),
	password: textFieldOptional({
		label: "labels.broadcastObsPassword",
		bottomText: "bottomTexts.broadcastObsPassword",
		maxLength: BROADCAST_OBS_PASSWORD_MAX_LENGTH,
		inputType: "password",
	}),
	inputName: textFieldOptional({
		label: "labels.broadcastObsInputName",
		bottomText: "bottomTexts.broadcastObsInputName",
		placeholder: "placeholders.broadcastObsInputName",
		maxLength: BROADCAST_OBS_INPUT_NAME_MAX_LENGTH,
	}),
});

/** Renders `broadcastObsAudioFormSchema`'s `inputName` as a dropdown of the sources read from OBS. */
export const broadcastObsInputNameSelectField = selectDynamicOptional({
	label: "labels.broadcastObsInputName",
	bottomText: "bottomTexts.broadcastObsInputNameSelect",
});

/** The arguments of the dashboard's mutations (`api/broadcast-cast-mutations.ts`), each naming its cast channel. */
export const broadcastMutationSchemas = {
	setScene: castChannelInput({ itemId: id, scene }),
	setTransition: castChannelInput({ itemId: id, transition }),
	setInk: castChannelInput({
		/** `undefined` goes back to the theme's team colors. */
		key: v.optional(v.picklist(BROADCAST_INK_COLORS.map((color) => color.key))),
		/** The featured match and how many of its results are on air, identifying the game on air. */
		matchId: id,
		resultCount: nonNegativeInteger,
	}),
	setSwapSides: castChannelInput({
		swapSides: v.boolean(),
		/** The featured match, the sides being swapped for it only. */
		matchId: id,
	}),
	setBracket: castChannelInput({
		itemId: id,
		/** `undefined` follows the featured match's bracket. */
		bracketIdx: v.optional(nonNegativeInteger),
	}),
	setBracketSide: castChannelInput({
		itemId: id,
		side: v.picklist(["winners", "losers"]),
		/** See `BroadcastBracketSideFocus`. */
		focus: v.union([v.picklist(["hidden", "remaining"]), nonNegativeInteger]),
	}),
	setTeam: castChannelInput({
		itemId: id,
		teamPick: v.union([v.picklist(["left", "right"]), id]),
	}),
	setTeamShowcase: castChannelInput({
		itemId: id,
		teamShowcase: v.picklist(BROADCAST_TEAM_SHOWCASES),
	}),
	setClip: castChannelInput({
		itemId: id,
		/** `undefined` leaves the replays footage to OBS. */
		clip: v.optional(clip),
	}),
	setDuration: castChannelInput({
		itemId: id,
		/** `undefined` stays on air until a Take. */
		durationMs: v.optional(durationMs),
	}),
	setAdvance: castChannelInput({
		itemId: id,
		advance: v.picklist(BROADCAST_ADVANCES),
	}),
	setCasterVolume: castChannelInput({ userId: id, volume }),
	setCastersMuted: castChannelInput({ areCastersMuted: v.boolean() }),
	/** Plays the tracks: from the start, or on from where the music was paused. */
	playMusic: castChannelInput({ tracks: musicTracks }),
	/** Changes the tracks of the music playing (or paused), the track playing playing on. */
	setMusicTracks: castChannelInput({ tracks: musicTracks }),
	channel: castChannelInput({}),
	skipMusic: castChannelInput({
		direction: v.picklist(["next", "previous"]),
		/** The track the skip was pressed on, a skip pressed on another one changes nothing. */
		trackId: musicTrackId,
	}),
	setMusicVolume: castChannelInput({ volume }),
	setMusicShuffle: castChannelInput({ isShuffled: v.boolean() }),
	removeFromQueue: castChannelInput({ itemId: id }),
	moveInQueue: castChannelInput({
		itemId: id,
		/** Where among the staged items it goes, `0` being next. */
		toIndex: nonNegativeInteger,
	}),
	take: castChannelInput({
		takeId: nonNegativeInteger,
		/** The featured match and how many of its results next showed, `undefined` without a match. */
		matchId: v.optional(id),
		resultCount: v.optional(nonNegativeInteger),
	}),
	showResults: castChannelInput({
		matchId: id,
		resultCount: nonNegativeInteger,
	}),
	updateTheme: castChannelInput(broadcastThemeSchema.entries),
};

import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import { getUser } from "~/features/auth/core/user.server";
import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import * as MapCutout from "../core/MapCutout";
import * as PlanMap from "../core/PlanMap";
import { readCallouts, readCutoutSettings } from "../plans-map-files.server";

/** Teams the viewer can share a map note with, none when logged out. */
export const mapNoteTeams = query(async () => {
	"use server";

	const user = getUser();
	if (!user) return [];

	return (await TeamRepository.findAllByMemberUserId(user.id)).map((team) => ({
		id: team.id,
		name: team.name,
	}));
}, "mapNoteTeams");

/** The map files of the checkout the map tool (a development page) edits. */
export const mapToolFiles = query(async () => {
	"use server";

	requireDevTools(getRequestEvent()!.request);

	return {
		/** What each map's cutout settings differ from the defaults by. */
		cutoutSettings: Object.fromEntries(
			PlanMap.allKeys().map((key) => [
				key,
				MapCutout.storedOf(readCutoutSettings(key)) ?? {},
			]),
		) as Record<PlanMap.MapKey, MapCutout.StoredSettings>,
		callouts: Object.fromEntries(
			stageIds.map((stageId) => [stageId, readCallouts(stageId)]),
		),
	};
}, "mapToolFiles");

import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as ScheduleViews from "../core/ScheduleViews.server";

/** The viewer's own schedule for its editor on `/events`, with their teams: the audiences of its visibility picker alongside their friends. */
export const mySchedule = query(async () => {
	"use server";

	const user = requireUser();

	const teams = await TeamRepository.findAllByMemberUserId(user.id);

	return {
		schedule: await ScheduleViews.myScheduleData(user.id),
		teams: teams.map((team) => ({ id: team.id, name: team.name })),
	};
}, "mySchedule");

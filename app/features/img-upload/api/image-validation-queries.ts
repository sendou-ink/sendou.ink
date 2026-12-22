import { query } from "@solidjs/router";
import { getUser } from "~/features/auth/core/user.server";
import * as ImageRepository from "../ImageRepository.server";

/** The oldest images waiting for staff to validate them and how many wait in all, `null` for a viewer who isn't staff. */
export const imageValidationQueue = query(async () => {
	"use server";

	if (!getUser()?.roles.includes("STAFF")) return null;

	return {
		unvalidated: await ImageRepository.findAllUnvalidated(),
		unvalidatedCount: await ImageRepository.countAllUnvalidated(),
	};
}, "imageValidationQueue");

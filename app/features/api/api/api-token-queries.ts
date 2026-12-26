import { query } from "@solidjs/router";
import { requireUser } from "~/features/auth/core/user.server";
import * as ApiRepository from "../ApiRepository.server";
import { checkUserHasApiAccess } from "../core/perms";

/** The viewer's tokens of the public API, `null` for one not generated, and whether they may have any. */
export const apiTokens = query(async () => {
	"use server";

	const user = requireUser();

	if (!(await checkUserHasApiAccess(user))) {
		return { hasAccess: false, readToken: null, writeToken: null };
	}

	const readToken = await ApiRepository.findTokenByUserId(user.id, "read");
	const writeToken = await ApiRepository.findTokenByUserId(user.id, "write");

	return {
		hasAccess: true,
		readToken: readToken?.token ?? null,
		writeToken: writeToken?.token ?? null,
	};
}, "apiTokens");

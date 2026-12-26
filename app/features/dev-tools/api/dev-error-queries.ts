import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as v from "valibot";
import { forbidden, notFound, unauthorized } from "~/utils/http-errors.server";
import { DEV_ERROR_KINDS } from "../dev-tools-constants";
import { requireDevTools } from "../dev-tools-utils.server";

/** Fails the way `kind` names, except for the kinds thrown by the page while it renders. */
export const devError = query(async (kind: string) => {
	"use server";

	requireDevTools(getRequestEvent()!.request);

	const parsedKind = v.safeParse(v.picklist(DEV_ERROR_KINDS), kind);
	if (!parsedKind.success) notFound();

	switch (parsedKind.output) {
		case "404":
			notFound();
			break;
		case "401":
			unauthorized();
			break;
		case "403":
			forbidden();
			break;
		case "500":
			throw new Error("Thrown on purpose by the dev tools");
	}

	return { kind: parsedKind.output };
}, "devError");

import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as v from "valibot";
import { requireDevTools } from "~/features/dev-tools/dev-tools-utils.server";
import { notFound } from "~/utils/http-errors.server";
import { sinceSchema } from "../changelog-search-params";
import * as Entries from "../core/entries.server";

/** The changelog entries of the checkout for the social media image, only the ones added after the commit `since` when given. */
export const changelogImage = query(async (since: string | null) => {
	"use server";

	requireDevTools(getRequestEvent()!.request);

	const parsedSince = v.safeParse(sinceSchema, since);
	if (!parsedSince.success) notFound();

	return {
		headSha: Entries.headSha(),
		entries: parsedSince.output
			? Entries.entriesSince(parsedSince.output)
			: Entries.allEntries(),
	};
}, "changelogImage");

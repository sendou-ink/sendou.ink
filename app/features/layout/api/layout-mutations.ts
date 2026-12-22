"use server";

import { getRequestEvent, respond } from "@solidjs/web";
import * as v from "valibot";
import { definePublicMutation } from "~/form/mutation.server";
import { getSidenavSession } from "../core/sidenav-session.server";

/** Remembers in a cookie whether the visitor keeps the side nav collapsed. Refreshes nothing, the layout switched already. */
export const setSideNavCollapsed = definePublicMutation(
	v.boolean(),
	async (collapsed) => {
		const sidenavSession = await getSidenavSession(getRequestEvent()!.request);
		sidenavSession.setCollapsed(collapsed);

		return respond(null, {
			headers: { "Set-Cookie": await sidenavSession.commit() },
			revalidate: [],
		});
	},
);

"use server";

import { getRequestEvent, respond } from "@solidjs/web";
import * as v from "valibot";
import { definePublicMutation } from "~/form/mutation.server";
import type { Theme } from "../core/provider";
import { getThemeSession } from "../core/theme-session.server";

// a value list, not `Theme`'s: the provider imports this module
const THEME_CHOICES = [
	"dark",
	"light",
	"auto",
] as const satisfies ReadonlyArray<Theme | "auto">;

/** Remembers the visitor's theme in a cookie, `"auto"` forgetting it (the system's theme is followed). Refreshes nothing, the page switched already. */
export const setTheme = definePublicMutation(
	v.picklist(THEME_CHOICES),
	async (theme) => {
		const themeSession = await getThemeSession(getRequestEvent()!.request);

		if (theme !== "auto") themeSession.setTheme(theme);

		return respond(null, {
			headers: {
				"Set-Cookie":
					theme === "auto"
						? await themeSession.destroy()
						: await themeSession.commit(),
			},
			revalidate: [],
		});
	},
);

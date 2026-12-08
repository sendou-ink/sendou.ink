import { data } from "react-router";
import * as v from "valibot";
import { defineAction } from "~/form/define-action.server";
import { notFound } from "~/utils/remix.server";
import { Theme } from "../core/provider";
import { getThemeSession } from "../core/theme-session.server";

const themeActionSchema = v.object({
	theme: v.picklist([...Object.values(Theme), "auto"]),
});

export const action = defineAction(
	{ body: themeActionSchema },
	async ({ request, body: { theme } }) => {
		const themeSession = await getThemeSession(request);

		if (theme === "auto") {
			return data(null, {
				headers: { "Set-Cookie": await themeSession.destroy() },
			});
		}

		themeSession.setTheme(theme);
		return data(null, {
			headers: { "Set-Cookie": await themeSession.commit() },
		});
	},
);

export const loader = () => notFound();

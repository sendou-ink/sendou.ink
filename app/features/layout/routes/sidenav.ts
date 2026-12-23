import * as v from "valibot";
import { getSidenavSession } from "~/features/layout/core/sidenav-session.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { redirect } from "~/utils/http";
import { safeReturnTo } from "~/utils/remix.server";

const sidenavSchema = v.object({
	collapsed: v.optional(v.string()),
	returnTo: v.optional(v.string()),
});

export const POST = defineHandler(
	{ body: sidenavSchema, onInvalidBody: "errorToast" },
	async ({ request, body }) => {
		const sidenavSession = await getSidenavSession(request);

		sidenavSession.setCollapsed(body.collapsed === "true");

		const headers = { "Set-Cookie": await sidenavSession.commit() };

		// a document form post (no JavaScript) has nowhere to show the data
		const returnTo = safeReturnTo(body.returnTo ?? null);
		if (returnTo) {
			return redirect(returnTo, { headers });
		}

		return Response.json({ success: true }, { headers });
	},
);

import * as UserRepository from "~/features/user-page/UserRepository.server";
import { isSupporter } from "~/modules/permissions/utils";
import type { Handler } from "~/modules/resource-routes/resource-route-handler.server";
import { redirect } from "~/utils/http";
import { userPage } from "~/utils/urls";

export const GET: Handler = async ({ params }) => {
	const user = await UserRepository.findByCustomUrl(params.customUrl!);

	if (!user || !isSupporter(user)) {
		return redirect("/");
	}

	return redirect(userPage(user));
};

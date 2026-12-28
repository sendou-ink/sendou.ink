import { canAccessLohiEndpoint } from "~/features/auth/core/lohi.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { updatePatreonData } from "~/modules/patreon";
import {
	defineHandler,
	type HandlerArgs,
} from "~/modules/resource-routes/resource-route-handler.server";
import { forbidden, unauthorizedIfFalsy } from "~/utils/http-errors.server";

export const POST = defineHandler(async ({ request }) => {
	if (!canAccessLohiEndpoint(request)) {
		forbidden();
	}

	await updatePatreonData();

	return null;
});

export const GET = ({ request }: HandlerArgs) => {
	unauthorizedIfFalsy(canAccessLohiEndpoint(request));

	return UserRepository.findAllPatrons();
};

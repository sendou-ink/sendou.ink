import * as UserRepository from "~/features/user-page/UserRepository.server";
import { updatePatreonData } from "~/modules/patreon";
import {
	defineHandler,
	type HandlerArgs,
} from "~/modules/resource-routes/resource-route-handler.server";
import {
	canAccessLohiEndpoint,
	forbidden,
	unauthorizedIfFalsy,
} from "~/utils/remix.server";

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

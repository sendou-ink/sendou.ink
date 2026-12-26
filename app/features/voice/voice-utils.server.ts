import { requireUser } from "~/features/auth/core/user.server";
import { isAdmin, isDev } from "~/modules/permissions/utils";
import { forbidden } from "~/utils/http-errors.server";

export function requireVoiceDashboardAccess() {
	const user = requireUser();
	if (!isAdmin(user) && !isDev(user)) {
		forbidden();
	}

	return user;
}

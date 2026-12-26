import { SENDOUQ_PAGE } from "~/utils/urls";
import { qSearchParams } from "./q-search-params";

export const sendouQInviteLink = (inviteCode: string) =>
	qSearchParams.href(SENDOUQ_PAGE, { join: inviteCode });

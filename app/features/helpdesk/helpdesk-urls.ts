import { HELPDESK_PAGE } from "~/utils/urls";
import { helpdeskNewSearchParams } from "./helpdesk-search-params";

export const helpdeskNewPage = (
	values: Parameters<typeof helpdeskNewSearchParams.href>[1] = {},
) => helpdeskNewSearchParams.href(`${HELPDESK_PAGE}/new`, values);

export const helpdeskPostPage = (postId: number) =>
	`${HELPDESK_PAGE}/${postId}`;

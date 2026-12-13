import { HELPDESK_PAGE, tournamentPage } from "~/utils/urls";
import { helpdeskNewSearchParams } from "./helpdesk-search-params";

type NewPageValues = Parameters<typeof helpdeskNewSearchParams.href>[1];

export const helpdeskNewPage = (values: NewPageValues = {}) =>
	helpdeskNewSearchParams.href(`${HELPDESK_PAGE}/new`, values);

/** The site page of a post, which also takes every post's actions. A tournament post's page redirects to {@link helpdeskPostPageOf}. */
export const helpdeskPostPage = (postId: number) =>
	`${HELPDESK_PAGE}/${postId}`;

/** Where a post is shown: on its tournament's helpdesk for a tournament post. */
export const helpdeskPostPageOf = (post: {
	id: number;
	tournamentId: number | null;
}) =>
	post.tournamentId === null
		? helpdeskPostPage(post.id)
		: tournamentHelpdeskPostPage(post.tournamentId, post.id);

export const tournamentHelpdeskPage = (tournamentId: number) =>
	`${tournamentPage(tournamentId)}/helpdesk`;

export const tournamentHelpdeskNewPage = (
	tournamentId: number,
	values: NewPageValues = {},
) =>
	helpdeskNewSearchParams.href(
		`${tournamentHelpdeskPage(tournamentId)}/new`,
		values,
	);

export const tournamentHelpdeskPostPage = (
	tournamentId: number,
	postId: number,
) => `${tournamentHelpdeskPage(tournamentId)}/${postId}`;

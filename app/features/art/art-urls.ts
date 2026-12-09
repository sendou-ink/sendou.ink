import type { Tables } from "~/db/tables";
import { userArtSearchParams } from "~/features/user-page/user-page-search-params";
import { type UserLinkArgs, userPage } from "~/utils/urls";
import {
	ART_TABS,
	artGridSearchParams,
	artNewSearchParams,
	artSearchParams,
} from "./art-search-params";
import type { ArtSource } from "./art-types";

/** The art page, on its showcase tab filtered by `tag` when given (only the showcase filters by tag). */
export const artPage = (tag?: string) =>
	tag ? artSearchParams.href("/art", { tag, tab: ART_TABS.SHOWCASE }) : "/art";

export const artTagsPage = () => "/art/tags";

export const userArtPage = (
	user: UserLinkArgs,
	source?: ArtSource,
	bigArtId?: number,
) =>
	artGridSearchParams.href(
		userArtSearchParams.href(`${userPage(user)}/art`, {
			...(source ? { source } : {}),
		}),
		{ big: bigArtId ?? null },
	);

export const newArtPage = (artId?: Tables["Art"]["id"]) =>
	artNewSearchParams.href(`${artPage()}/new`, { art: artId ?? null });

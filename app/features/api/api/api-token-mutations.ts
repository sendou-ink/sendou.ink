"use server";

import { refreshApiTokensCache } from "~/features/api-public/api-public-utils.server";
import { defineMutation } from "~/form/mutation.server";
import { forbidden } from "~/utils/http-errors.server";
import { successToast } from "~/utils/toasts.server";
import * as ApiRepository from "../ApiRepository.server";
import { apiTokenTypeSchema } from "../api-schemas";
import { checkUserHasApiAccess } from "../core/perms";
import * as queries from "./api-token-queries";

/** Gives the viewer a new token of the type, the one they had stops working. */
export const generateApiToken = defineMutation(
	apiTokenTypeSchema,
	async (type, { user }) => {
		if (!(await checkUserHasApiAccess(user))) forbidden();

		await ApiRepository.generateToken(user.id, type);
		await refreshApiTokensCache();

		return successToast(
			`${type === "read" ? "Read" : "Write"} token generated successfully`,
			{ revalidate: [queries.apiTokens.key] },
		);
	},
);

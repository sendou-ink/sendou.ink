"use server";

import { redirect, reload } from "@solidjs/web";
import * as buildQueries from "~/features/builds/api/build-queries";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import type { BuildAbilitiesTuple } from "~/modules/in-game-lists/types";
import { LimitReachedError } from "~/utils/errors";
import { id } from "~/utils/schema";
import { toDBBoolean } from "~/utils/sql";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { userBuildsPage } from "~/utils/urls";
import * as UserRepository from "../UserRepository.server";
import { buildSortingSchema } from "../user-page-schemas";
import { newBuildSchemaServer } from "../user-page-schemas.server";
import * as queries from "./user-build-queries";
import * as userPageQueries from "./user-page-queries";

export const deleteBuild = defineMutation(id, async (buildId, { user }) => {
	const ownerId = await BuildRepository.findOwnerIdById(buildId);
	errorToastIfFalsy(ownerId === user.id, "Build to delete not found", {
		revalidate: buildsChangedKeys(),
	});

	await BuildRepository.deleteById(buildId);

	return reload({ revalidate: buildsChangedKeys() });
});

/** Sets the order the viewer's builds are listed in, `null` for the default order. */
export const updateBuildSorting = defineMutation(
	buildSortingSchema,
	async (buildSorting) => {
		await UserRepository.updateOwnBuildSorting(buildSorting);

		return reload({ revalidate: [queries.userBuilds.key] });
	},
);

/** Saves the build of the build form, a new one or the viewer's build it edits, and goes to their builds. */
export const saveBuild = defineFormMutation(
	newBuildSchemaServer,
	async (build, { user }) => {
		const commonArgs = {
			title: build.title,
			description: build.description,
			abilities: build.abilities as BuildAbilitiesTuple,
			headGearSplId: build.head,
			clothesGearSplId: build.clothes,
			shoesGearSplId: build.shoes,
			modes: build.modes,
			weaponSplIds: build.weapons.map((w) => w.id),
			ownerId: user.id,
			isPrivate: toDBBoolean(build.isPrivate),
		};

		if (build.buildToEditId) {
			await BuildRepository.update({
				id: build.buildToEditId,
				...commonArgs,
			});
		} else {
			try {
				await BuildRepository.insert(commonArgs);
			} catch (error) {
				if (error instanceof LimitReachedError) {
					return fieldErrors({ title: "builds:reachBuildMaxCount" });
				}
				throw error;
			}
		}

		return redirect(userBuildsPage(user), { revalidate: buildsChangedKeys() });
	},
);

/** What a build saved or removed changes: the builds of the user and of its weapons, the form's starting values, the user page's builds widget and count (its tab and the build form's limit). */
function buildsChangedKeys() {
	return [
		queries.userBuilds.key,
		buildQueries.weaponBuilds.key,
		queries.buildForm.key,
		userPageQueries.userPageLayout.key,
		userPageQueries.userWidgets.key,
	];
}

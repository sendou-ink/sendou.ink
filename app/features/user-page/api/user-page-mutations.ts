"use server";

import { redirect, reload } from "@solidjs/web";
import * as v from "valibot";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import * as adminQueries from "~/features/admin/api/admin-queries";
import * as ModActionLogRepository from "~/features/admin/ModActionLogRepository.server";
import * as rootQueries from "~/features/layout/api/root-queries";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { StoredWidget } from "~/features/user-page/core/widgets/types";
import type { ImageFieldValue } from "~/form/image-field";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { isSupporter } from "~/modules/permissions/utils";
import { badRequestIfFalsy, forbidden } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import { toDBBoolean } from "~/utils/sql";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { userPage, userResultsPage } from "~/utils/urls";
import * as UserRepository from "../UserRepository.server";
import {
	HIGHLIGHT_CHECKBOX_NAME,
	HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME,
} from "../user-page-constants";
import {
	addModNoteSchema,
	editHighlightsActionSchema,
	userEditProfileBaseSchema,
	widgetSettingsSchema,
	widgetsEditSchema,
} from "../user-page-schemas";
import * as queries from "./user-page-queries";

const WIDGET_KEYS = [queries.userWidgets.key, queries.widgetsForm.key];
const MOD_NOTE_KEYS = [queries.userAdminInfo.key, adminQueries.modLog.key];

/** Saves the profile edit form of the viewer and goes to their page (at its new custom URL if it changed). */
export const editProfile = defineFormMutation(
	userEditProfileBaseSchema,
	async (values, { user }) => {
		if (values.customUrl) {
			const existingUser = await UserRepository.findByCustomUrl(
				values.customUrl,
			);
			if (existingUser && existingUser.id !== user.id) {
				return fieldErrors({
					customUrl: "forms:errors.profileCustomUrlDuplicate",
				});
			}
		}

		const hasSupporterRole = user.roles?.includes("SUPPORTER");
		if (!hasSupporterRole) {
			const current = await UserRepository.findEditableProfileById(user.id);
			errorToastIfFalsy(
				isKeptOrRemoved(values.customAvatar, current?.customAvatarImgId),
				"Only supporters can set a new custom avatar",
			);
		}

		const data = await resolveImageFields({
			schema: userEditProfileBaseSchema,
			data: values,
		});

		const [subjectPronoun, objectPronoun] = data.pronouns ?? [null, null];
		const pronouns =
			subjectPronoun && objectPronoun
				? JSON.stringify({ subject: subjectPronoun, object: objectPronoun })
				: null;

		const isArtist = user.roles?.includes("ARTIST");

		const editedUser = await UserRepository.updateOwnProfile({
			country: data.country,
			customUrl: data.customUrl,
			customName: data.customName,
			pronouns,
			inGameName: data.inGameName,
			commissionsOpen: toDBBoolean(Boolean(isArtist) && data.commissionsOpen),
			commissionText: isArtist ? data.commissionText : null,
			customAvatarImgId: data.customAvatar,
		});

		for (const tournamentId of editedUser.inGameNameUpdatedTournamentIds) {
			clearTournamentDataCache(tournamentId);
		}

		UserCardRepository.clearCachedUserCard(user.id);

		return redirect(userPage(editedUser), {
			revalidate: [
				queries.userPageLayout.key,
				queries.userWidgets.key,
				queries.userProfileForm.key,
				rootQueries.viewer.key,
				rootQueries.chatRoomList.key,
			],
		});
	},
);

/**
 * Saves the widgets of the viewer's profile and goes to it. Widgets beyond what the viewer may have (a supporter
 * perk) answer with a field error.
 */
export const saveWidgets = defineMutation(
	widgetsEditSchema(true),
	async (input, { user }) => {
		const userIsSupporter = isSupporter(user);
		if (!v.safeParse(widgetsEditSchema(userIsSupporter), input).success) {
			return fieldErrors({ widgets: "user:widgets.saveError" });
		}

		const widgets = (input.widgets as StoredWidget[]).map((widget) =>
			withAllowedSettings(widget, userIsSupporter),
		);

		await UserRepository.upsertWidgets(user.id, widgets);

		return redirect(userPage(user), { revalidate: WIDGET_KEYS });
	},
);

/** Saves the settings of one widget shown on the viewer's profile, leaving the rest of their layout as it is. */
export const saveWidgetSettings = defineMutation(
	widgetSettingsSchema,
	async (input, { user }) => {
		const widget = withAllowedSettings(
			input as StoredWidget,
			isSupporter(user),
		);

		const shownWidgets = await UserRepository.findStoredWidgetsByUserId(
			user.id,
		);
		errorToastIfFalsy(
			shownWidgets.some((shown) => shown.id === widget.id),
			"This widget is no longer on your profile",
			{ revalidate: WIDGET_KEYS },
		);

		await UserRepository.updateWidget(user.id, widget);

		return reload({ revalidate: WIDGET_KEYS });
	},
);

/** Sets which of the viewer's results are their highlights and goes to their results. */
export const updateResultHighlights = defineMutation(
	editHighlightsActionSchema,
	async (input, { user }) => {
		await UserRepository.updateOwnResultHighlights({
			resultTeamIds: input[HIGHLIGHT_CHECKBOX_NAME],
			resultTournamentTeamIds: input[HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME],
		});

		return redirect(userResultsPage(user), {
			revalidate: [
				queries.userResults.key,
				queries.userResultHighlights.key,
				queries.userWidgets.key,
			],
		});
	},
);

export const addModNote = defineFormMutation(
	addModNoteSchema,
	async ({ userId, value }) => {
		requireRole("STAFF");

		await AdminRepository.addModNote({ userId, text: value });
		await ModActionLogRepository.insert({
			type: "ADD_MOD_NOTE",
			targetUserId: userId,
			metadata: { text: value },
		});

		return reload({ revalidate: MOD_NOTE_KEYS });
	},
);

export const deleteModNote = defineMutation(id, async (noteId, { user }) => {
	requireRole("STAFF");

	const note = badRequestIfFalsy(await AdminRepository.findModNoteById(noteId));

	if (note.authorId !== user.id) {
		forbidden();
	}

	await AdminRepository.deleteModNote(noteId);
	await ModActionLogRepository.insert({
		type: "DELETE_MOD_NOTE",
		targetUserId: note.userId,
		metadata: { text: note.text },
	});

	return reload({ revalidate: MOD_NOTE_KEYS });
});

function withAllowedSettings(
	widget: StoredWidget,
	userIsSupporter: boolean,
): StoredWidget {
	if (widget.id === "trophies-owned") {
		return withAllowedFavoriteTrophies(widget, userIsSupporter);
	}
	if (widget.id === "trophies-authored" && !userIsSupporter) {
		return { ...widget, settings: { favoriteTrophyIds: [] } };
	}

	return widget;
}

/** Favorite trophies are a supporter perk, and a hidden trophy can't be a favorite. */
function withAllowedFavoriteTrophies(
	widget: Extract<StoredWidget, { id: "trophies-owned" }>,
	userIsSupporter: boolean,
): StoredWidget {
	const hiddenTrophyIds = new Set(widget.settings.hiddenTrophyIds);

	return {
		...widget,
		settings: {
			...widget.settings,
			favoriteTrophyIds: userIsSupporter
				? widget.settings.favoriteTrophyIds.filter(
						(trophyId) => !hiddenTrophyIds.has(trophyId),
					)
				: [],
		},
	};
}

function isKeptOrRemoved(
	avatar: ImageFieldValue,
	currentImgId: number | null | undefined,
) {
	return (
		avatar === null ||
		(avatar.type === "EXISTING" && avatar.imgId === currentImgId)
	);
}

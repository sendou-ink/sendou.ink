"use server";

import { REVALIDATE_ALL, reload } from "@solidjs/web";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { ConcurrentModificationError } from "~/utils/errors";
import { logger } from "~/utils/logger";
import {
	errorToast,
	errorToastIfFalsy,
	successToast,
} from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { stripDisabledEffects } from "../core/model-analysis";
import * as TrophyBackfill from "../core/TrophyBackfill.server";
import * as TrophyCache from "../core/TrophyCache.server";
import * as TrophyRepository from "../TrophyRepository.server";
import { TROPHY_PENDING_PER_USER_LIMIT } from "../trophies-constants";
import {
	backfillTrophySchema,
	createTrophyFormSchema,
	declineTrophySchema,
	updateTrophyFormSchema,
} from "../trophies-schemas";
import {
	canBackfillTrophies,
	canReviewTrophies,
	compressTrophyModel,
	TROPHY_SUBMISSION_NOTIFIED_IDS,
} from "../trophies-utils";
import * as queries from "./trophy-queries";

const SUBMISSION_KEYS = [
	queries.trophySubmissions.key,
	queries.reviewedTrophySubmissions.key,
];

/** For errors of someone else having handled the submission first. */
const STALE_SUBMISSION = { revalidate: SUBMISSION_KEYS };
/** For errors of a picked tournament having got a trophy since. */
const STALE_BACKFILL = { revalidate: [queries.backfillableTournaments.key] };

/** Submits a new trophy for review. */
export const submitTrophy = defineFormMutation(
	createTrophyFormSchema,
	async (values, { user }) => {
		await requireRoomForSubmission(user);

		if (await TrophyRepository.existsByName({ name: values.name })) {
			return fieldErrors({ name: "forms:errors.trophyNameTaken" });
		}

		await TrophyRepository.createPending({
			name: values.name,
			model: compressTrophyModel(stripDisabledEffects(values.model)),
			description: values.description ?? "",
			organizationId: values.organizationId,
			submitterUserId: user.id,
			creatorId: values.creatorId ?? user.id,
		});

		await notifyReviewersOfSubmission({
			trophyName: values.name,
			submitter: user,
		});

		return reload({ revalidate: [queries.trophySubmissions.key] });
	},
);

/** Submits an edit of a trophy for review, by someone who can edit it. */
export const submitTrophyUpdate = defineFormMutation(
	updateTrophyFormSchema,
	async (values, { user }) => {
		await requireRoomForSubmission(user);

		const trophy = await TrophyRepository.findById(values.targetTrophyId);
		errorToastIfFalsy(trophy, "Trophy not found");
		requirePermission(trophy, "EDIT");

		const nameExists = await TrophyRepository.existsByName({
			name: values.name,
			excludeTrophyId: values.targetTrophyId,
		});
		if (nameExists) {
			return fieldErrors({ name: "forms:errors.trophyNameTaken" });
		}

		await TrophyRepository.createPending({
			name: values.name,
			model: compressTrophyModel(stripDisabledEffects(values.model)),
			description: values.description ?? "",
			organizationId: values.organizationId,
			submitterUserId: user.id,
			targetTrophyId: values.targetTrophyId,
			managerId: values.managerId,
			creatorId: values.creatorId ?? undefined,
		});

		await notifyReviewersOfSubmission({
			trophyName: values.name,
			submitter: user,
		});

		return reload({ revalidate: [queries.trophySubmissions.key] });
	},
);

/** Deletes a trophy submission, by its submitter or a reviewer. */
export const deleteSubmission = defineMutation(
	id,
	async (pendingTrophyId, { user }) => {
		const pending = await TrophyRepository.findPendingById(pendingTrophyId);
		errorToastIfFalsy(pending, "Pending trophy not found", STALE_SUBMISSION);

		const isOwner = pending.submitterUserId === user.id;
		errorToastIfFalsy(isOwner || canReviewTrophies(user), "Not allowed");

		await TrophyRepository.deletePending(pendingTrophyId);

		await resolveSubmittedNotification(pending.name);

		return reload({ revalidate: SUBMISSION_KEYS });
	},
);

/** Declines a trophy submission with a reason its submitter sees, by a reviewer. */
export const declineSubmission = defineMutation(
	declineTrophySchema,
	async ({ pendingTrophyId, reason }, { user }) => {
		errorToastIfFalsy(canReviewTrophies(user), "Not allowed");

		const pending = await TrophyRepository.findPendingById(pendingTrophyId);
		errorToastIfFalsy(pending, "Pending trophy not found", STALE_SUBMISSION);
		errorToastIfFalsy(
			!pending.declinedAt,
			"Trophy is already declined",
			STALE_SUBMISSION,
		);
		errorToastIfFalsy(
			!pending.acceptedAt,
			"Cannot decline an accepted trophy",
			STALE_SUBMISSION,
		);

		const declined = await TrophyRepository.declinePending({
			id: pendingTrophyId,
			reason,
			declinedByUserId: user.id,
		});
		errorToastIfFalsy(
			declined,
			"Cannot decline an accepted trophy",
			STALE_SUBMISSION,
		);

		if (pending.submitterUserId !== user.id) {
			notify({
				userIds: [pending.submitterUserId],
				notification: {
					type: "TROPHY_SUBMISSION_DECLINED",
					meta: { trophyName: pending.name },
				},
			});
		}

		await resolveSubmittedNotification(pending.name);

		return reload({ revalidate: SUBMISSION_KEYS });
	},
);

/** Approves a trophy submission, by a reviewer. The last approval needed adds the trophy, or saves its edit. */
export const approveSubmission = defineMutation(
	id,
	async (pendingTrophyId, { user }) => {
		errorToastIfFalsy(canReviewTrophies(user), "Not allowed");

		const pending = await TrophyRepository.findPendingById(pendingTrophyId);

		errorToastIfFalsy(pending, "Pending trophy not found", STALE_SUBMISSION);
		errorToastIfFalsy(
			!pending.declinedAt,
			"Cannot approve a declined trophy",
			STALE_SUBMISSION,
		);
		errorToastIfFalsy(
			!pending.acceptedAt,
			"Trophy is already accepted",
			STALE_SUBMISSION,
		);
		errorToastIfFalsy(
			!pending.approvals.some((a) => a.userId === user.id),
			"Already approved",
			STALE_SUBMISSION,
		);

		const inserted = await TrophyRepository.addApproval({
			pendingTrophyId,
			userId: user.id,
		});

		if (inserted) {
			TrophyCache.clear();

			if (pending.submitterUserId !== user.id) {
				notify({
					userIds: [pending.submitterUserId],
					notification: {
						type: "TROPHY_SUBMISSION_ACCEPTED",
						meta: { trophyName: pending.name, trophyId: inserted.id },
					},
				});
			}

			await resolveSubmittedNotification(pending.name);

			// everything, as organization, user and calendar pages show trophies too
			return reload();
		}

		// still needs approvals from the other reviewers
		await resolveNotifications({
			userIds: [user.id],
			type: "TROPHY_SUBMITTED",
			meta: { trophyName: pending.name },
		});

		return reload({ revalidate: [queries.trophySubmissions.key] });
	},
);

/** Awards a trophy to the winners picked of past tournaments of a series, by who can backfill trophies. */
export const backfillTrophy = defineMutation(
	backfillTrophySchema,
	async (input, { user }) => {
		errorToastIfFalsy(canBackfillTrophies(user), "Not allowed");

		const trophy = await TrophyRepository.findById(input.trophyId);
		errorToastIfFalsy(trophy, "Trophy not found");
		errorToastIfFalsy(trophy.organizationId, "Trophy has no organization");

		const tournaments = await TrophyBackfill.backfillableTournaments({
			organizationId: trophy.organizationId,
			seriesId: input.seriesId,
		});
		errorToastIfFalsy(tournaments, "Series not found");

		const awards = input.awards.map((award) => {
			const tournament = tournaments.find(
				(candidate) => candidate.tournamentId === award.tournamentId,
			);
			errorToastIfFalsy(
				tournament,
				"Tournament can't be backfilled",
				STALE_BACKFILL,
			);
			errorToastIfFalsy(
				award.userIds.every((userId) =>
					tournament.winners.some((winner) => winner.id === userId),
				),
				"Only the winners of a tournament can receive its trophy",
			);

			return {
				tournamentId: award.tournamentId,
				tournamentTeamId: tournament.tournamentTeamId,
				userIds: award.userIds,
			};
		});

		try {
			await TrophyRepository.backfill({ trophyId: trophy.id, awards });
		} catch (error) {
			if (error instanceof ConcurrentModificationError) {
				errorToast(
					"A tournament got a trophy in the meantime, try again",
					STALE_BACKFILL,
				);
			}
			throw error;
		}

		logger.info(
			`Trophy ${trophy.id} backfilled by user ${user.id}: ${JSON.stringify(awards)}`,
		);

		TrophyCache.clear();
		ShowcaseTournaments.clearCachedTournaments();

		// everything, as organization, user and calendar pages show trophies too
		return successToast(
			`${trophy.name} awarded for ${awards.length} tournament(s)`,
			{ revalidate: REVALIDATE_ALL },
		);
	},
);

async function requireRoomForSubmission(user: AuthenticatedUser) {
	const pendingCount = await TrophyRepository.unreviewedCountBySubmitter(
		user.id,
	);
	errorToastIfFalsy(
		pendingCount < TROPHY_PENDING_PER_USER_LIMIT,
		"Pending trophy limit reached",
	);
}

function resolveSubmittedNotification(trophyName: string) {
	return resolveNotifications({
		userIds: TROPHY_SUBMISSION_NOTIFIED_IDS,
		type: "TROPHY_SUBMITTED",
		meta: { trophyName },
	});
}

async function notifyReviewersOfSubmission({
	trophyName,
	submitter,
}: {
	trophyName: string;
	submitter: AuthenticatedUser;
}) {
	const reviewerIds = await UserRepository.existingUserIds(
		TROPHY_SUBMISSION_NOTIFIED_IDS.filter((userId) => userId !== submitter.id),
	);

	notify({
		userIds: reviewerIds,
		notification: {
			type: "TROPHY_SUBMITTED",
			meta: { trophyName, submitterUsername: submitter.username },
		},
	});
}

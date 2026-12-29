import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import {
	type AuthenticatedUser,
	requireUser,
} from "~/features/auth/core/user.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { hasPermission } from "~/modules/permissions/utils";
import {
	forbidden,
	notFoundIfNullish,
	parseParams,
} from "~/utils/http-errors.server";
import { id, idObject } from "~/utils/schema";
import type { NoArgsQueryData } from "~/utils/types";
import * as TrophyBackfill from "../core/TrophyBackfill.server";
import * as TrophyCache from "../core/TrophyCache.server";
import * as XpTrophy from "../core/XpTrophy";
import * as TrophyRepository from "../TrophyRepository.server";
import { TROPHY_MODEL_CACHE_CONTROL } from "../trophies-constants";
import { canBackfillTrophies, canReviewTrophies } from "../trophies-utils";

export type TrophyTournament = Awaited<
	ReturnType<typeof trophyTournaments>
>[number];

export type TrophyWins = Awaited<ReturnType<typeof trophyWins>>;

export type BackfillableTournament = Awaited<
	ReturnType<typeof backfillableTournaments>
>[number];

export type PendingTrophy = NoArgsQueryData<
	typeof trophySubmissions
>["pendingTrophies"][number];

export type XpTrophiesData = NoArgsQueryData<typeof xpTrophies>;

export type ManageableTrophies = NoArgsQueryData<typeof manageableTrophies>;

/** Every tournament trophy, for the list of `/trophies`. */
export const trophies = query(async () => {
	"use server";

	return TrophyCache.all();
}, "trophies");

export const xpTrophies = query(async () => {
	"use server";

	return R.sortBy(await TrophyRepository.findAllXp(), (trophy) =>
		XpTrophy.VARIANTS.findIndex((variant) => variant.code === trophy.code),
	);
}, "xpTrophies");

/**
 * The trophy of `/trophies/:id` with its owners and the tournaments it was awarded in, or for an X Power trophy the
 * weapons its owners reached it with (`null` for the others).
 */
export const trophyDetails = query(async (trophyId: string) => {
	"use server";

	const trophy = notFoundIfNullish(
		await TrophyRepository.findById(parsedId(trophyId)),
	);

	const xpVariant = XpTrophy.parseCode(trophy.code);

	return {
		trophy,
		tournaments: await TrophyRepository.findTournamentsByTrophyId(trophy.id),
		xpWeapons: xpVariant
			? await TrophyRepository.findXpWeaponCountsById({
					trophyId: trophy.id,
					weaponIds: XpTrophy.categoryWeaponIds(xpVariant.category),
					milestone: xpVariant.milestone,
				})
			: null,
	};
}, "trophyDetails");

/** The 3D model of a trophy, read by the prize popover of a tournament's card. */
export const trophyModel = query(async (trophyId: number) => {
	"use server";

	return respond(await modelOfTrophy(trophyId), {
		headers: { "Cache-Control": TROPHY_MODEL_CACHE_CONTROL },
	});
}, "trophyModel");

/** {@link trophyModel} without the caching: the edit form submits the model back, so an old one would undo an edit. */
export const editableTrophyModel = query(async (trophyId: number) => {
	"use server";

	return modelOfTrophy(trophyId);
}, "editableTrophyModel");

/** The tournaments a trophy was awarded in, read by the trophy dialog of an organization's page. */
export const trophyTournaments = query(async (trophyId: number) => {
	"use server";

	return TrophyRepository.findTournamentsByTrophyId(parsedId(trophyId));
}, "trophyTournaments");

/** The tournaments a user won a trophy in with their teams, read by the trophy dialog of the user's page. */
export const trophyWins = query(
	async (args: v.InferOutput<typeof trophyOfUserSchema>) => {
		"use server";

		const { trophyId, userId } = parseParams({
			params: { trophyId: String(args.trophyId), userId: String(args.userId) },
			schema: trophyOfUserSchema,
		});

		const wins = await TrophyRepository.findWinsByOwner({ trophyId, userId });

		const { userCards } = await UserCardRepository.findAllByUserIds({
			userIds: R.unique(wins.flatMap((win) => win.members.map((m) => m.id))),
		});

		return { wins, userCards };
	},
	"trophyWins",
);

/** A user's X Rank placements with the weapons of an X Power trophy, read by the trophy dialog of the user's page. */
export const trophyPlacements = query(
	async (args: v.InferOutput<typeof trophyOfUserSchema>) => {
		"use server";

		const { trophyId, userId } = parseParams({
			params: { trophyId: String(args.trophyId), userId: String(args.userId) },
			schema: trophyOfUserSchema,
		});

		const xpVariant = notFoundIfNullish(
			XpTrophy.parseCode(await TrophyRepository.findCodeById(trophyId)),
		);

		return XRankPlacementRepository.findPlacementsByUserId(userId, {
			weaponIds: XpTrophy.categoryWeaponIds(xpVariant.category),
		});
	},
	"trophyPlacements",
);

/** The trophy submissions awaiting review `/trophies/new` lists: the viewer's own, or everyone's for a reviewer. */
export const trophySubmissions = query(async () => {
	"use server";

	const user = requireUser();

	return {
		canReview: canReviewTrophies(user),
		ownUnreviewedCount: await TrophyRepository.unreviewedCountBySubmitter(
			user.id,
		),
		pendingTrophies: await submissionsShownTo(user, { isReviewed: false }),
	};
}, "trophySubmissions");

/**
 * The accepted and declined submissions, the viewer's own or everyone's for a reviewer. Apart from
 * {@link trophySubmissions} as their models add up, read once the page's reviewed tab is opened.
 */
export const reviewedTrophySubmissions = query(async () => {
	"use server";

	return submissionsShownTo(requireUser(), { isReviewed: true });
}, "reviewedTrophySubmissions");

/** The trophies the viewer can edit, and those they can award for past tournaments with the series to pick them from. */
export const manageableTrophies = query(async () => {
	"use server";

	const user = requireUser();

	const allTrophies = await TrophyRepository.findAllForEditing();
	const backfillTrophies = canBackfillTrophies(user) ? allTrophies : [];
	const backfillSeries = (
		await TournamentOrganizationRepository.findAllSeriesByOrganizationIds(
			R.unique(
				backfillTrophies.flatMap((trophy) =>
					trophy.organizationId ? [trophy.organizationId] : [],
				),
			),
		)
	).map((series) => R.pick(series, ["id", "name", "organizationId"]));

	return {
		editableTrophies: allTrophies.filter((trophy) =>
			hasPermission(trophy, "EDIT", user),
		),
		backfillTrophies,
		backfillSeries,
	};
}, "manageableTrophies");

export const backfillableTournaments = query(
	async (args: v.InferOutput<typeof trophyOfSeriesSchema>) => {
		"use server";

		if (!canBackfillTrophies(requireUser())) {
			forbidden();
		}

		const { trophyId, seriesId } = parseParams({
			params: {
				trophyId: String(args.trophyId),
				seriesId: String(args.seriesId),
			},
			schema: trophyOfSeriesSchema,
		});

		const trophy = notFoundIfNullish(await TrophyRepository.findById(trophyId));

		return notFoundIfNullish(
			trophy.organizationId
				? await TrophyBackfill.backfillableTournaments({
						organizationId: trophy.organizationId,
						seriesId,
					})
				: null,
		);
	},
	"backfillableTournaments",
);

const trophyOfUserSchema = v.object({ trophyId: id, userId: id });

const trophyOfSeriesSchema = v.object({ trophyId: id, seriesId: id });

async function modelOfTrophy(trophyId: number) {
	return notFoundIfNullish(
		await TrophyRepository.findModelById(parsedId(trophyId)),
	);
}

function parsedId(trophyId: string | number) {
	return parseParams({ params: { id: String(trophyId) }, schema: idObject }).id;
}

/** Only reviewers see everyone's submissions and who reviewed them. */
async function submissionsShownTo(
	user: AuthenticatedUser,
	{ isReviewed }: { isReviewed: boolean },
) {
	if (canReviewTrophies(user)) {
		return TrophyRepository.findAllPending({ isReviewed });
	}

	const own = await TrophyRepository.findAllPending({
		isReviewed,
		submitterUserId: user.id,
	});

	return own.map(stripReviewerInfo);
}

function stripReviewerInfo(
	item: Awaited<ReturnType<typeof TrophyRepository.findAllPending>>[number],
) {
	return {
		...item,
		approvals: item.approvals.map(() => ({
			userId: null as number | null,
			username: null as string | null,
			createdAt: 0,
		})),
		declinedByUserId: null,
		declinedByUsername: null,
	};
}

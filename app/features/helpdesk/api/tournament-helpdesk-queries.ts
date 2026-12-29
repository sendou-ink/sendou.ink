import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import { isBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { redirect } from "~/utils/http";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import * as HelpdeskInbox from "../HelpdeskInbox.server";
import * as HelpdeskPostDetail from "../HelpdeskPostDetail.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import {
	helpdeskInboxSearchParams,
	helpdeskInboxSearchParamsSchema,
} from "../helpdesk-search-params";
import { helpdeskPostPageOf, tournamentHelpdeskPage } from "../helpdesk-urls";

export type TournamentHelpdeskData = Awaited<
	ReturnType<typeof tournamentHelpdeskInbox>
>;

/**
 * What `/to/:id/helpdesk` shows: for the tournament's organizers its inbox (see `HelpdeskInbox.load` for when it
 * redirects) with the open requests for a TO, for others the requests they or their team filed. A 404 when the
 * tournament's helpdesk is off.
 */
export const tournamentHelpdeskInbox = query(
	async (
		tournamentIdParam: string,
		inboxParams: SearchParamsValues<typeof helpdeskInboxSearchParams.shape>,
	) => {
		"use server";

		const parsedInboxParams = v.safeParse(
			helpdeskInboxSearchParamsSchema,
			inboxParams,
		);
		if (!parsedInboxParams.success) notFound();

		const { tournament, tournamentId, user } = await tournamentFromParams(
			{ id: tournamentIdParam },
			{ for: "view" },
		);
		if (!TournamentHelpdesk.settingsOf(tournament.ctx.settings).enabled) {
			notFound();
		}

		if (user && tournament.isOrganizer(user)) {
			const inbox = await HelpdeskInbox.load({
				request: getRequestEvent()!.request,
				url: new URL(
					helpdeskInboxSearchParams.href(
						tournamentHelpdeskPage(tournamentId),
						parsedInboxParams.output,
					),
					"http://localhost",
				),
				user,
				tournamentId,
			});

			// a finalized tournament's matches can't be reopened, its requests are moot
			const toRequests = tournament.ctx.isFinalized
				? []
				: await TournamentMatchRepository.findAllOpenToRequestsByTournamentId(
						tournamentId,
					);

			return {
				type: "INBOX" as const,
				inbox,
				toRequests: toRequests.map((toRequest) => ({
					...toRequest,
					teamName: tournament.teamById(toRequest.tournamentTeamId)?.name ?? "",
					match:
						TournamentHelpdesk.teamMatchesOf(
							tournament,
							toRequest.tournamentTeamId,
						).find((match) => match.matchId === toRequest.matchId) ?? null,
				})),
			};
		}

		const requester = requireUser();
		const team = tournament.teamMemberOfByUser(requester);
		const posts = await HelpdeskRepository.findAllByTournamentIdForRequester({
			tournamentId,
			userId: requester.id,
			tournamentTeamId: team?.id ?? null,
		});

		return {
			type: "REQUESTER" as const,
			canPost: !tournament.ctx.isFinalized,
			posts: posts.map((post) => ({
				...post,
				status: HelpdeskPost.statusOf(post),
			})),
		};
	},
	"tournamentHelpdeskInbox",
);

/** The note, the categories and the requester's team of the tournament's new request form, or why they can't file one. */
export const tournamentHelpdeskNewPost = query(
	async (tournamentIdParam: string) => {
		"use server";

		const { tournament, tournamentId } = await tournamentFromParams(
			{ id: tournamentIdParam },
			{ for: "view" },
		);
		const user = requireUser();
		const settings = TournamentHelpdesk.settingsOf(tournament.ctx.settings);
		if (!settings.enabled) notFound();

		const team = tournament.teamMemberOfByUser(user);

		return {
			note: settings.readBeforeAsking
				? { text: settings.readBeforeAsking }
				: null,
			blockReason: HelpdeskPost.newPostBlockReason({
				openPostCount: await HelpdeskRepository.countOpenByAuthorId({
					authorId: user.id,
					tournamentId,
				}),
				recentPostCount: await HelpdeskRepository.countRecentByAuthorId(
					user.id,
				),
				isTournamentFinalized: Boolean(tournament.ctx.isFinalized),
				isBannedByOrganization: await isBannedByOrganization({
					tournament,
					userId: user.id,
				}),
			}),
			categories: TournamentHelpdesk.categoriesOf({ hasTeam: Boolean(team) }),
			teamMembers: team
				? await UserRepository.findAllByIds(team.memberUserIds)
				: [],
			teamCaptainId: team?.ownerUserId ?? null,
			addPlayerPage: TournamentHelpdesk.addPlayerPageOf(tournament, user),
		};
	},
	"tournamentHelpdeskNewPost",
);

/** A request of the tournament's helpdesk for who may view it. One filed elsewhere redirects to its page there. */
export const tournamentHelpdeskPost = query(
	async (tournamentIdParam: string, postId: string) => {
		"use server";

		const { tournamentId } = await tournamentFromParams(
			{ id: tournamentIdParam },
			{ for: "view" },
		);
		const parsedPostId = v.safeParse(id, postId);
		if (!parsedPostId.success) notFound();

		const { detail } = notFoundIfNullish(
			await HelpdeskPostDetail.load(parsedPostId.output, getUser()),
		);
		if (detail.post.tournamentId !== tournamentId) {
			throw redirect(helpdeskPostPageOf(detail.post));
		}

		return detail;
	},
	"tournamentHelpdeskPost",
);

/**
 * The chat rooms of the request shown on its own page, or beside the inbox, of the tournament's helpdesk, for the
 * chat. None when there is no such request or the viewer may not see it.
 */
export const tournamentHelpdeskChatRooms = query(
	async (tournamentIdParam: string, postId: string | number | null) => {
		"use server";

		const user = getUser();
		const parsedTournamentId = v.safeParse(id, tournamentIdParam);
		const parsedPostId = v.safeParse(id, postId);
		if (!user || !parsedTournamentId.success || !parsedPostId.success) {
			return [];
		}

		return HelpdeskInbox.chatRoomsOf({
			postId: parsedPostId.output,
			user,
			tournamentId: parsedTournamentId.output,
		});
	},
	"tournamentHelpdeskChatRooms",
);

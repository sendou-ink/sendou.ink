import type { NotNull } from "kysely";
import { db } from "~/db/sql";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import {
	concatUserSubmittedImagePrefix,
	jsonArrayFrom,
} from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentOrganizationResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: organizationId } = parseParams({ params, schema: idObject });

	const organization = notFoundIfNullish(
		await db
			.selectFrom("TournamentOrganization")
			.leftJoin(
				"UserSubmittedImage",
				"UserSubmittedImage.id",
				"TournamentOrganization.avatarImgId",
			)
			.select((eb) => [
				"TournamentOrganization.id",
				"TournamentOrganization.name",
				"TournamentOrganization.description",
				"TournamentOrganization.socials",
				"TournamentOrganization.slug",
				concatUserSubmittedImagePrefix(eb.ref("UserSubmittedImage.url")).as(
					"logoUrl",
				),
				jsonArrayFrom(
					eb
						.selectFrom("TournamentOrganizationMember")
						.innerJoin("User", "User.id", "TournamentOrganizationMember.userId")
						.select([
							"User.id",
							"User.discordId",
							"User.username",
							"User.pronouns",
							"TournamentOrganizationMember.role",
							"TournamentOrganizationMember.roleDisplayName",
						])
						.where(
							"TournamentOrganizationMember.organizationId",
							"=",
							organizationId,
						)
						.where("User.discordId", "is not", null)
						.$narrowType<{ discordId: NotNull }>(),
				).as("members"),
			])
			.where("TournamentOrganization.id", "=", organizationId)
			.executeTakeFirst(),
	);

	const result: GetTournamentOrganizationResponse = {
		id: organization.id,
		name: organization.name,
		description: organization.description,
		logoUrl: organization.logoUrl,
		socialLinkUrls: organization.socials ?? [],
		url: `${SENDOU_INK_BASE_URL}${tournamentOrganizationPage({ organizationSlug: organization.slug })}`,
		members: organization.members.map((member) => ({
			userId: member.id,
			discordId: member.discordId,
			name: member.username,
			pronouns: member.pronouns,
			role: member.role,
			roleDisplayName: member.roleDisplayName,
		})),
	};

	return Response.json(result);
};

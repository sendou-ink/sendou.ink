import { requireUser } from "~/features/auth/core/user.server";
import * as Badges from "~/features/badges/core/Badges.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { defineAction } from "~/form/define-action.server";
import { getServerTFunction } from "~/modules/i18n/i18next.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { redirect } from "~/utils/http";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { mySlugify } from "~/utils/urls";
import { refreshTentativeTiersCache } from "../core/tentativeTiers.server";
import * as TournamentOrganizationRepository from "../TournamentOrganizationRepository.server";
import { organizationEditFormSchema } from "../tournament-organization-schemas";
import { organizationFromParams } from "../tournament-organization-utils.server";

export const action = defineAction(
	{ body: organizationEditFormSchema },
	async ({ params, resolveImages }) => {
		const user = requireUser();
		const organization = await organizationFromParams(params);

		requirePermission(organization, "EDIT");

		const data = await resolveImages({
			isCurrentImgId: (imgId) => imgId === organization.avatarImgId,
		});

		const t = getServerTFunction(["org"]);

		if (
			!data.members.some(
				(member) => member.userId === user.id && member.role === "ADMIN",
			)
		) {
			return {
				fieldErrors: { members: t("org:edit.form.errors.noUnadmin") },
			};
		}

		const duplicateOrganization =
			await TournamentOrganizationRepository.findBySlug(mySlugify(data.name));
		if (duplicateOrganization && duplicateOrganization.id !== organization.id) {
			return { fieldErrors: { name: "forms:errors.duplicateOrgName" } };
		}

		const attachableBadgeIds = new Set(
			(
				await Badges.attachable({
					managerIds: organization.members.map((member) => member.id),
					attached: organization.badges,
				})
			).map((badge) => badge.id),
		);
		errorToastIfFalsy(
			data.badges.every((badgeId) => attachableBadgeIds.has(badgeId)),
			"Only badges a member of the organization manages can be attached",
		);

		const socials = data.socials.filter((s) => s.length > 0);

		const newOrganization = await TournamentOrganizationRepository.update({
			id: organization.id,
			name: data.name,
			description: data.description,
			socials: socials.length > 0 ? socials : null,
			helpdeskWebhookUrl: data.helpdeskWebhookUrl,
			avatarImgId: data.logo,
			members: data.members,
			series: data.series.map(({ seriesId, ...series }) => ({
				...series,
				id: seriesId,
			})),
			badges: data.badges,
		});

		// members may have changed: clear the participation info map (front page)
		ShowcaseTournaments.clearParticipationInfoMap();

		// which tournaments belong to which series may have changed
		await refreshTentativeTiersCache();

		// and tournament data caches so permission changes show immediately
		for (const tournament of await TournamentOrganizationRepository.findAllUnfinalizedEvents(
			organization.id,
		)) {
			clearTournamentDataCache(tournament.id);
		}

		return redirect(
			tournamentOrganizationPage({ organizationSlug: newOrganization.slug }),
		);
	},
);

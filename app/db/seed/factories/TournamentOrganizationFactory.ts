import type { Tables } from "~/db/tables";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import { invariant } from "~/utils/invariant";
import { defineFactory } from "../core/defineFactory";
import * as ImageFactory from "./ImageFactory";

type Member = {
	userId: number;
	role: Tables["TournamentOrganizationMember"]["role"];
	/** Shown in place of the role's name. */
	roleDisplayName?: string | null;
};

type InsertArgs = Parameters<typeof TournamentOrganizationRepository.insert>[0];
type UpdateArgs = Parameters<typeof TournamentOrganizationRepository.update>[0];

type Options = {
	/** Members besides the owner, who is an admin of the organization regardless. */
	members?: Array<Member>;
	isEstablished?: boolean;
	isArchived?: boolean;
	description?: string | null;
	socials?: string[] | null;
	series?: Array<
		Omit<UpdateArgs["series"][number], "helpdeskWebhookUrl"> & {
			helpdeskWebhookUrl?: string | null;
		}
	>;
	/** The organization-wide helpdesk Discord webhook. */
	helpdeskWebhookUrl?: string | null;
	/** Filename of the logo; one seeded to the local image storage renders in dev. */
	avatarFileName?: string;
	/** Users banned from the organization's events, without an expiry. */
	bannedUserIds?: number[];
};

/** `ownerId` is added as admin by the repository. Slug follows from the name. */
export const { create, createMany } = defineFactory({
	defaults: ({ seq }) => ({
		name: `Organization ${seq}`,
	}),
	insert: async (args: InsertArgs) => ({
		...(await TournamentOrganizationRepository.insert(args)),
		ownerId: args.ownerId,
	}),
	applyOptions: async (
		org,
		{
			members,
			isEstablished,
			isArchived,
			description,
			socials,
			series,
			helpdeskWebhookUrl,
			avatarFileName,
			bannedUserIds,
		}: Options,
	) => {
		for (const userId of bannedUserIds ?? []) {
			await TournamentOrganizationRepository.upsertBannedUser({
				organizationId: org.id,
				userId,
				privateNote: null,
				expiresAt: null,
			});
		}

		if (isEstablished) {
			await TournamentOrganizationRepository.updateIsEstablished(org.id, true);
		}

		if (isArchived) {
			await TournamentOrganizationRepository.updateIsArchived(org.id, true);
		}

		if (
			members ||
			description !== undefined ||
			socials ||
			series ||
			helpdeskWebhookUrl !== undefined ||
			avatarFileName
		) {
			await applyUpdate(org, {
				members,
				description,
				socials,
				series,
				helpdeskWebhookUrl,
				avatarFileName,
			});
		}
	},
});

async function applyUpdate(
	{ slug, ownerId }: { slug: string; ownerId: number },
	{
		members,
		description,
		socials,
		series,
		helpdeskWebhookUrl,
		avatarFileName,
	}: Omit<Options, "isEstablished" | "isArchived">,
) {
	const org = await TournamentOrganizationRepository.findBySlug(slug);
	invariant(org, "Organization not found");
	const webhookUrls =
		await TournamentOrganizationRepository.findHelpdeskWebhookUrlsById(org.id);

	const avatar = avatarFileName
		? await ImageFactory.create(
				{ submitterUserId: ownerId, url: avatarFileName },
				{ isValidated: true },
			)
		: null;

	// the org edit page saves everything at once, so existing values are read back and sent along
	await TournamentOrganizationRepository.update({
		id: org.id,
		name: org.name,
		description: description !== undefined ? description : org.description,
		socials: socials ?? org.socials,
		helpdeskWebhookUrl:
			helpdeskWebhookUrl !== undefined
				? helpdeskWebhookUrl
				: (webhookUrls?.helpdeskWebhookUrl ?? null),
		avatarImgId: avatar?.id,
		members: [
			...org.members.map((member) => ({
				userId: member.id,
				role: member.role,
				roleDisplayName: member.roleDisplayName,
			})),
			...(members ?? []).map((member) => ({
				...member,
				roleDisplayName: member.roleDisplayName ?? null,
			})),
		],
		series: (series ?? []).map((oneSeries) => ({
			...oneSeries,
			helpdeskWebhookUrl: oneSeries.helpdeskWebhookUrl ?? null,
		})),
		badges: [],
	});
}

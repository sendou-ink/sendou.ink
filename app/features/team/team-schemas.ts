import * as v from "valibot";
import type { UserMapModePreferences } from "~/db/tables-json";
import { mapModePreferencesValueSchema } from "~/features/settings/match-profile-schemas";
import {
	array,
	customField,
	fieldset,
	hidden,
	idConstant,
	image,
	select,
	selectOptional,
	textAreaOptional,
	textField,
	textFieldOptional,
	toggle,
} from "~/form/fields";
import { id, superRefine, themeInputSchema } from "~/utils/schema";
import {
	CUSTOM_ROLE_MAX_LENGTH,
	TEAM,
	TEAM_MEMBER_ROLES,
} from "./team-constants";
import { teamCustomUrl } from "./team-utils";

/** The `customUrl` of the team a mutation acts on. */
export const teamCustomUrlSchema = v.pipe(v.string(), v.minLength(1));

const teamCustomUrlField = () => hidden(teamCustomUrlSchema);

export const teamMutationSchema = v.object({
	customUrl: teamCustomUrlSchema,
});

export const transferOwnershipSchema = v.object({
	customUrl: teamCustomUrlSchema,
	newOwnerUserId: id,
});

export const joinTeamSchema = v.object({
	customUrl: teamCustomUrlSchema,
	inviteCode: v.pipe(v.string(), v.maxLength(100)),
});

const teamNameValidate = {
	func: (teamName: string) => {
		const customUrl = teamCustomUrl(teamName);

		return customUrl.length > 0 && customUrl !== "new";
	},
	message: "forms:errors.noOnlySpecialCharacters",
} as const;

export const createTeamSchema = v.object({
	name: textField({
		label: "labels.name",
		minLength: TEAM.NAME_MIN_LENGTH,
		maxLength: TEAM.NAME_MAX_LENGTH,
		validate: teamNameValidate,
	}),
});

export const editTeamFormSchema = v.object({
	customUrl: teamCustomUrlField(),
	name: textField({
		label: "labels.name",
		bottomText: "bottomTexts.name",
		minLength: TEAM.NAME_MIN_LENGTH,
		maxLength: TEAM.NAME_MAX_LENGTH,
		validate: teamNameValidate,
	}),
	tag: textFieldOptional({
		label: "labels.tag",
		bottomText: "bottomTexts.tag",
		maxLength: TEAM.TAG_MAX_LENGTH,
	}),
	bsky: textFieldOptional({
		label: "labels.teamBsky",
		leftAddon: "https://bsky.app/profile/",
		inputMode: "url",
		maxLength: TEAM.BSKY_MAX_LENGTH,
	}),
	bio: textAreaOptional({
		label: "labels.bio",
		maxLength: TEAM.BIO_MAX_LENGTH,
	}),
	logo: image({ label: "labels.logo" }),
	banner: image({ label: "labels.banner", dimensions: "thick-banner" }),
});

export const updateTeamCustomThemeSchema = v.object({
	customUrl: teamCustomUrlSchema,
	newValue: v.nullable(themeInputSchema),
});

export const updateTeamMapModePreferencesSchema = v.object({
	customUrl: teamCustomUrlField(),
	mapModePreferences: customField(
		{ initialValue: { modes: [], pool: [] } satisfies UserMapModePreferences },
		mapModePreferencesValueSchema,
	),
});

/** Sentinel `role` value selected to switch a member to a free-text custom role. Never stored. */
export const CUSTOM_ROLE_VALUE = "CUSTOM" as const;

export const updateRosterSchema = v.pipe(
	v.object({
		customUrl: teamCustomUrlField(),
		/** Members shown when the page loaded, so ones who joined later aren't kicked for being absent from `members`. */
		loadedMemberIds: hidden(
			v.pipe(v.array(id), v.maxLength(TEAM.MAX_MEMBER_COUNT)),
		),
		members: array({
			max: TEAM.MAX_MEMBER_COUNT,
			addable: false,
			sortable: true,
			field: fieldset({
				fields: v.object({
					userId: idConstant(),
					role: selectOptional({
						label: "labels.teamMemberRole",
						items: [
							...TEAM_MEMBER_ROLES.map((role) => ({
								value: role,
								label: `options.teamMemberRole.${role}` as const,
							})),
							{
								value: CUSTOM_ROLE_VALUE,
								label: "options.teamMemberRole.CUSTOM" as const,
							},
						],
					}),
					customRole: textFieldOptional({
						label: "labels.teamMemberCustomRole",
						maxLength: CUSTOM_ROLE_MAX_LENGTH,
					}),
					roleType: select({
						label: "labels.teamMemberRoleType",
						items: [
							{ value: "PLAYER", label: "options.teamMemberRoleType.PLAYER" },
							{ value: "OTHER", label: "options.teamMemberRoleType.OTHER" },
						],
					}),
					isManager: toggle({ label: "labels.teamEditor" }),
				}),
			}),
		}),
	}),
	superRefine((data, ctx) => {
		for (const [index, member] of data.members.entries()) {
			const isCustom = member.role === CUSTOM_ROLE_VALUE;

			if (isCustom && !member.customRole) {
				ctx.addIssue({
					path: ["members", index, "customRole"],
					message: "forms:errors.customRoleRequired",
				});
			}
		}
	}),
);

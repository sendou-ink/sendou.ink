import { ChevronLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import * as R from "remeda";
import { LinkButton } from "~/components/elements/Button";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import { MatchProfileSummary } from "~/features/match-profile/components/MatchProfileSummary";
import { PLUS_TIERS } from "~/features/plus-suggestions/plus-suggestions-constants";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import type { FormFieldItemsWithImage, SelectOption } from "~/form/types";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { useHasRole } from "~/modules/permissions/hooks";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { LFG_PAGE, navIconUrl } from "~/utils/urls";
import { action } from "../actions/lfg.new.server";
import * as LFGPost from "../core/LFGPost";
import { TIMEZONES } from "../lfg-constants";
import { lfgNewSchema } from "../lfg-schemas";
import { loader } from "../loaders/lfg.new.server";

export { action, loader };

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "New LFG post",
		image: ogPageImage("lfg"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["lfg", "team"],
	breadcrumb: () => ({
		imgPath: navIconUrl("lfg"),
		href: LFG_PAGE,
		type: "IMAGE",
	}),
};

const browserTimezone = () => {
	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (TIMEZONES.includes(tz)) return tz;
	} catch {
		// ignore
	}
	return TIMEZONES[0];
};

export default function LFGNewPostPage() {
	const isPlusServerMember = useHasRole("PLUS_SERVER_MEMBER");
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common", "lfg"]);
	const user = useUser();
	const availableTypes = useAvailablePostTypes();

	if (availableTypes.length === 0) {
		return (
			<Main halfWidth className="stack items-center">
				<h2 className="text-lg mb-4">{t("lfg:new.noMorePosts")}</h2>
				<LinkButton to={LFG_PAGE} icon={<ChevronLeft />}>
					{t("common:actions.goBack")}
				</LinkButton>
			</Main>
		);
	}

	const typeOptions: SelectOption[] = availableTypes.map((type) => ({
		value: type,
		label: `${t(`lfg:types.${type}`)}${data.team && LFGPost.isTeamType(type) ? ` (${data.team.name})` : ""}`,
	}));

	const timezoneOptions: SelectOption[] = TIMEZONES.map((tz) => ({
		value: tz,
		label: tz,
	}));

	const plusTierOptions: SelectOption[] = PLUS_TIERS.filter(
		(tier) => user?.plusTier && tier >= user.plusTier,
	).map((tier) => ({
		value: String(tier),
		label: `+${tier} ${tier > 1 ? t("lfg:filters.orAbove") : ""}`.trim(),
	}));

	return (
		<Main halfWidth>
			<SendouForm
				schema={lfgNewSchema}
				title={data.postToEdit ? "Editing LFG post" : "New LFG post"}
				defaultValues={{
					postId: data.postToEdit?.id,
					type: data.postToEdit?.type ?? availableTypes[0],
					timezone: data.postToEdit?.timezone ?? browserTimezone(),
					postText: data.postToEdit?.text ?? "",
					teamMemberIds: defaultTeamMemberIds(data, user?.id),
					plusTierVisibility: data.postToEdit?.plusTierVisibility
						? String(data.postToEdit.plusTierVisibility)
						: null,
					languages: (data.languages ?? []) as UnifiedLanguageCode[],
				}}
			>
				<FormField
					name="type"
					options={typeOptions}
					disabled={!!data.postToEdit}
				/>
				<FormField name="timezone" options={timezoneOptions} />
				<FormField name="postText" />
				<ConditionalTeamMembers />
				<ConditionalFields
					isPlusServerMember={isPlusServerMember}
					plusTierOptions={plusTierOptions}
				/>
				<FormField name="languages" />
				<ConditionalWeaponPool />
			</SendouForm>
		</Main>
	);
}

function ConditionalFields({
	isPlusServerMember,
	plusTierOptions,
}: {
	isPlusServerMember: boolean;
	plusTierOptions: SelectOption[];
}) {
	const { values } = useFormFieldContext();
	const type = values.type as Tables["LFGPost"]["type"];

	return isPlusServerMember && !LFGPost.isCoachingOffer(type) ? (
		<FormField name="plusTierVisibility" options={plusTierOptions} />
	) : null;
}

function ConditionalTeamMembers() {
	const { t } = useTranslation(["team"]);
	const data = useLoaderData<typeof loader>();
	const user = useUser();
	const { values } = useFormFieldContext();
	const type = values.type as Tables["LFGPost"]["type"];

	if (!data.team || !LFGPost.isTeamType(type)) {
		return null;
	}

	const membersCurrentUserFirst = R.sortBy(
		data.team.members,
		(member) => member.id !== user?.id,
	);

	const options: FormFieldItemsWithImage<string> = membersCurrentUserFirst.map(
		(member) => {
			const role =
				member.customRole ||
				(member.role ? t(`team:roles.${member.role}`) : null);

			return {
				value: String(member.id),
				label: role ? `${member.username} (${role})` : member.username,
				disabled: member.id === user?.id,
			};
		},
	);

	return <FormField name="teamMemberIds" options={options} />;
}

function ConditionalWeaponPool() {
	const { values } = useFormFieldContext();
	const type = values.type as Tables["LFGPost"]["type"];

	return !LFGPost.isCoachingOffer(type) ? <WeaponPool /> : null;
}

function WeaponPool() {
	const { t } = useTranslation(["lfg"]);
	const data = useLoaderData<typeof loader>();

	return (
		<div>
			<Label>{t("lfg:new.weaponPool.header")}</Label>
			<MatchProfileSummary weaponPool={data.weaponPool} />
		</div>
	);
}

function defaultTeamMemberIds(
	data: ReturnType<typeof useLoaderData<typeof loader>>,
	userId: number | undefined,
) {
	const members = data.team?.members ?? [];
	const editedPostIds = data.postToEdit?.teamMemberIds;

	const isShown = (member: (typeof members)[number]) => {
		if (member.id === userId) return true;
		if (editedPostIds) return editedPostIds.includes(member.id);

		return Boolean(data.postToEdit) || member.isOnRoster;
	};

	return members.filter(isShown).map((member) => String(member.id));
}

const useAvailablePostTypes = () => {
	const data = useLoaderData<typeof loader>();

	return LFGPost.availableTypes({
		hasTeam: Boolean(data.team),
		ownPostTypes: data.userPostTypes,
		editedPostType: data.postToEdit?.type ?? null,
	});
};

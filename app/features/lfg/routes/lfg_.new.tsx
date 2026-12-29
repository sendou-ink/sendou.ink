import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, Show } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { ChevronLeft } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import { MatchProfileSummary } from "~/features/match-profile/components/MatchProfileSummary";
import { PLUS_TIERS } from "~/features/plus-suggestions/plus-suggestions-constants";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import type { FormFieldItemsWithImage, SelectOption } from "~/form/types";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { useMetaTags } from "~/hooks/useMetaTags";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { localTimeZone } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import { selectableTimezone, TIMEZONES } from "~/utils/timezones";
import { LFG_PAGE, navIconUrl } from "~/utils/urls";
import * as mutations from "../api/lfg-mutations";
import * as queries from "../api/lfg-queries";
import * as LFGPost from "../core/LFGPost";
import { lfgNewSchema } from "../lfg-schemas";
import { lfgNewSearchParams } from "../lfg-search-params";

export const route = defineFileRoute("/lfg/new", {
	preload: ({ location }) =>
		void queries.lfgPostForm(
			lfgNewSearchParams.parse(new URLSearchParams(location.search)).postId,
		),
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("lfg"),
	href: LFG_PAGE,
	type: "IMAGE",
});

export default function LFGNewPostPage() {
	const isPlusServerMember = useHasRole("PLUS_SERVER_MEMBER");
	const searchParams = useLocationSearchParams(lfgNewSearchParams);
	const data = createMemo(() => queries.lfgPostForm(searchParams().postId));
	const { t } = useTranslation(["common", "lfg"]);
	const user = useUser();
	const refreshOwnCard = useRefreshOwnUserCard();
	const { timeZone, isLoaded } = useUserIntlPreference();

	useMetaTags(() => ({ title: "New LFG post", image: ogPageImage("lfg") }));

	const availableTypes = () =>
		LFGPost.availableTypes({
			hasTeam: Boolean(data().team),
			ownPostTypes: data().userPostTypes,
			editedPostType: data().postToEdit?.type ?? null,
		});

	const typeLabel = (type: Tables["LFGPost"]["type"]) => {
		const team = data().team;
		const teamName = team && LFGPost.isTeamType(type) ? ` (${team.name})` : "";

		return `${t(`lfg:types.${type}`)}${teamName}`;
	};

	const typeOptions = (): SelectOption[] =>
		availableTypes().map((type) => ({
			value: type,
			label: typeLabel(type),
		}));

	const timezoneOptions: SelectOption[] = TIMEZONES.map((tz) => ({
		value: tz,
		label: tz,
	}));

	const plusTierOptions = (): SelectOption[] =>
		PLUS_TIERS.filter((tier) => {
			const plusTier = user()?.plusTier;
			return plusTier && tier >= plusTier;
		}).map((tier) => ({
			value: String(tier),
			label: `+${tier} ${tier > 1 ? t("lfg:filters.orAbove") : ""}`.trim(),
		}));

	return (
		<Show
			when={availableTypes().length > 0}
			fallback={
				<Main halfWidth class="stack items-center">
					<h2 class="text-lg mb-4">{t("lfg:new.noMorePosts")}</h2>
					<LinkButton to={LFG_PAGE} icon={<ChevronLeft />}>
						{t("common:actions.goBack")}
					</LinkButton>
				</Main>
			}
		>
			<Main halfWidth>
				{/* the form reads its default values once, the time zone has to be known by then */}
				{isLoaded() ? (
					<SendouForm
						schema={lfgNewSchema}
						mutation={mutations.savePost}
						onSuccess={refreshOwnCard}
						title={data().postToEdit ? "Editing LFG post" : "New LFG post"}
						defaultValues={{
							postId: data().postToEdit?.id,
							type: data().postToEdit?.type ?? availableTypes()[0],
							timezone:
								data().postToEdit?.timezone ??
								selectableTimezone(timeZone() ?? localTimeZone()),
							postText: data().postToEdit?.text ?? "",
							teamMemberIds: defaultTeamMemberIds(data(), user()?.id),
							plusTierVisibility: data().postToEdit?.plusTierVisibility
								? String(data().postToEdit!.plusTierVisibility)
								: null,
							languages: (data().languages ?? []) as UnifiedLanguageCode[],
						}}
					>
						<FormField
							name="type"
							options={typeOptions()}
							disabled={!!data().postToEdit}
						/>
						<FormField name="timezone" options={timezoneOptions} />
						<FormField name="postText" />
						<ConditionalTeamMembers team={data().team} />
						<ConditionalFields
							isPlusServerMember={isPlusServerMember()}
							plusTierOptions={plusTierOptions()}
						/>
						<FormField name="languages" />
						<ConditionalWeaponPool weaponPool={data().weaponPool} />
					</SendouForm>
				) : null}
			</Main>
		</Show>
	);
}

function ConditionalFields(props: {
	isPlusServerMember: boolean;
	plusTierOptions: SelectOption[];
}) {
	const type = useFormValue("type") as () => Tables["LFGPost"]["type"];

	return (
		<>
			{props.isPlusServerMember && !LFGPost.isCoachingOffer(type()) ? (
				<FormField name="plusTierVisibility" options={props.plusTierOptions} />
			) : null}
		</>
	);
}

function ConditionalTeamMembers(props: {
	team: queries.LfgPostFormData["team"];
}) {
	const { t } = useTranslation(["team"]);
	const user = useUser();
	const type = useFormValue("type") as () => Tables["LFGPost"]["type"];

	const options = (): FormFieldItemsWithImage<string> => {
		const membersCurrentUserFirst = R.sortBy(
			props.team?.members ?? [],
			(member) => member.id !== user()?.id,
		);

		return membersCurrentUserFirst.map((member) => {
			const role =
				member.customRole ||
				(member.role ? t(`team:roles.${member.role}`) : null);

			return {
				value: String(member.id),
				label: role ? `${member.username} (${role})` : member.username,
				disabled: member.id === user()?.id,
			};
		});
	};

	return (
		<>
			{props.team && LFGPost.isTeamType(type()) ? (
				<FormField name="teamMemberIds" options={options()} />
			) : null}
		</>
	);
}

function ConditionalWeaponPool(props: {
	weaponPool: queries.LfgPostFormData["weaponPool"];
}) {
	const type = useFormValue("type") as () => Tables["LFGPost"]["type"];

	return (
		<>
			{!LFGPost.isCoachingOffer(type()) ? (
				<WeaponPool weaponPool={props.weaponPool} />
			) : null}
		</>
	);
}

function WeaponPool(props: {
	weaponPool: queries.LfgPostFormData["weaponPool"];
}) {
	const { t } = useTranslation(["lfg"]);

	return (
		<div>
			<Label>{t("lfg:new.weaponPool.header")}</Label>
			<MatchProfileSummary weaponPool={props.weaponPool} />
		</div>
	);
}

function defaultTeamMemberIds(
	data: Pick<queries.LfgPostFormData, "team" | "postToEdit">,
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

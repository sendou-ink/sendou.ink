// twin-of: lfg.new.tsx@916d38ced0aa

import { Show } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { ChevronLeft } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import type { Tables } from "~/db/tables";
import { useUser } from "~/features/auth/core/user";
import { MatchProfileSummary } from "~/features/match-profile/components/MatchProfileSummary";
import { PLUS_TIERS } from "~/features/plus-suggestions/plus-suggestions-constants";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import type { SelectOption } from "~/form/types";
import { useLoaderData } from "~/glue/matches";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { LFG_PAGE, navIconUrl } from "~/utils/urls";
import * as LFGPost from "../core/LFGPost";
import { TIMEZONES } from "../lfg-constants";
import { lfgNewSchema } from "../lfg-schemas";
import type { loader } from "../loaders/lfg.new.server";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "New LFG post",
		image: ogPageImage("lfg"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["lfg"],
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

	const typeOptions = (): SelectOption[] =>
		availableTypes().map((type) => ({
			value: type,
			label: `${t(`lfg:types.${type}`)}${data.team && LFGPost.isTeamType(type) ? ` (${data.team.name})` : ""}`,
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
				<SendouForm
					schema={lfgNewSchema}
					title={data.postToEdit ? "Editing LFG post" : "New LFG post"}
					defaultValues={{
						postId: data.postToEdit?.id,
						type: data.postToEdit?.type ?? availableTypes()[0],
						timezone: data.postToEdit?.timezone ?? browserTimezone(),
						postText: data.postToEdit?.text ?? "",
						plusTierVisibility: data.postToEdit?.plusTierVisibility
							? String(data.postToEdit.plusTierVisibility)
							: null,
						languages: (data.languages ?? []) as UnifiedLanguageCode[],
					}}
				>
					<FormField
						name="type"
						options={typeOptions()}
						disabled={!!data.postToEdit}
					/>
					<FormField name="timezone" options={timezoneOptions} />
					<FormField name="postText" />
					<ConditionalFields
						isPlusServerMember={isPlusServerMember()}
						plusTierOptions={plusTierOptions()}
					/>
					<FormField name="languages" />
					<ConditionalWeaponPool />
				</SendouForm>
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

function ConditionalWeaponPool() {
	const type = useFormValue("type") as () => Tables["LFGPost"]["type"];

	return <>{!LFGPost.isCoachingOffer(type()) ? <WeaponPool /> : null}</>;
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

function useAvailablePostTypes() {
	const data = useLoaderData<typeof loader>();

	return () =>
		LFGPost.availableTypes({
			hasTeam: Boolean(data.team),
			ownPostTypes: data.userPostTypes,
			editedPostType: data.postToEdit?.type ?? null,
		});
}

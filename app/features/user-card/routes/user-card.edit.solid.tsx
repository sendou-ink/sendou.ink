// twin-of: user-card.edit.tsx@da781a6f95ac

import { For } from "solid-js";
import { Main } from "~/components/Main";
import { HowToLinkPopover } from "~/features/top-search/components/HowToLinkPopover";
import { userCardEditPage } from "~/features/user-card/user-card-urls";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { existingImage } from "~/form/image-field";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { PRESET_COLORS } from "../../tier-list-maker/tier-list-maker-constants";
import type { loader } from "../loaders/user-card.edit.server";
import { updateUserCardSchema } from "../user-card-schemas";
import { userCardEditSearchParams } from "../user-card-search-params";
import { isValidUnverifiedXp } from "../user-card-utils";
import styles from "./user-card.edit.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["user"],
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Edit user card",
		location: args.location,
	});
};

export default function UserCardEditPage() {
	const { t } = useTranslation(["user"]);
	const data = useLoaderData<typeof loader>();
	const [returnTo] = useSearchParam(userCardEditSearchParams, "returnTo");
	const formAction = () => {
		const returnToValue = returnTo();
		return returnToValue
			? userCardEditPage({ returnTo: returnToValue })
			: undefined;
	};

	return (
		<Main halfWidth>
			<div class="stack md">
				<div>
					<h2 class="text-lg">{t("user:card.edit.title")}</h2>
					{!data.hasLinkedPlayer ? <HowToLinkPopover /> : null}
				</div>
				<SendouForm
					schema={updateUserCardSchema}
					action={formAction()}
					defaultValues={defaultValues(data)}
				>
					<CardEditFields />
				</SendouForm>
			</div>
		</Main>
	);
}

function defaultValues(data: Awaited<ReturnType<typeof loader>>) {
	const banner = data.card.banner;
	// a stored self-reported peak XP is only autofilled while it's still a valid (submittable) claim
	const peakXp =
		data.extras.unverifiedPeakXP &&
		isValidUnverifiedXp({
			unverified: data.extras.unverifiedPeakXP.overall,
			verified: data.verifiedPeakXp,
		})
			? data.extras.unverifiedPeakXP
			: null;

	return {
		shortBio: data.card.shortBio ?? "",
		bannerType: banner.type,
		bannerColor: banner.type === "COLOR" ? banner.hexCode : PRESET_COLORS[0],
		bannerStageId: banner.type === "STAGE" ? banner.stageId : 1,
		bannerImage: existingImage(
			data.extras.bannerImgId,
			data.extras.bannerImageUrl,
		),
		xpDivision: data.extras.xpDivision,
		unverifiedXpPoints: peakXp?.overall,
		hideXp: data.extras.hiddenCardStats.includes("XP"),
		hideDiv: data.extras.hiddenCardStats.includes("DIV"),
	};
}

function CardEditFields() {
	const { t } = useTranslation(["user"]);
	const data = useLoaderData<typeof loader>();
	const { values } = useFormFieldContext();

	const bannerType = () => values().bannerType as "COLOR" | "STAGE" | "URL";

	return (
		<div class="stack md">
			<FormField name="shortBio" />
			<FormField name="bannerType" />
			{bannerType() === "COLOR" ? <BannerColorField /> : null}
			{bannerType() === "STAGE" ? <FormField name="bannerStageId" /> : null}
			{bannerType() === "URL" ? (
				data.isSupporter ? (
					<FormField name="bannerImage" />
				) : (
					<p class={styles.supporterOnly}>
						{t("user:card.edit.supporterOnlyBanner")}
					</p>
				)
			) : null}
			<FormField name="xpDivision" />
			<FormField name="unverifiedXpPoints" />
			{data.presentStats.includes("XP") ? <FormField name="hideXp" /> : null}
			{data.presentStats.includes("DIV") ? <FormField name="hideDiv" /> : null}
		</div>
	);
}

function BannerColorField() {
	const { t } = useTranslation(["user"]);

	return (
		<FormField name="bannerColor">
			{(fieldProps: CustomFieldRenderProps) => (
				<fieldset>
					<legend class={styles.swatchesLegend}>
						{t("user:card.edit.bannerColor")}
					</legend>
					<div class={styles.swatches}>
						<For each={PRESET_COLORS}>
							{(color) => (
								<button
									type="button"
									class={[
										styles.swatch,
										{ [styles.swatchSelected]: fieldProps.value === color },
									]}
									style={{ "background-color": color }}
									onClick={() => fieldProps.onChange(color)}
									aria-label={color}
									aria-pressed={fieldProps.value === color ? "true" : "false"}
								/>
							)}
						</For>
					</div>
				</fieldset>
			)}
		</FormField>
	);
}

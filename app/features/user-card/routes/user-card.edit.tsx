import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, For } from "solid-js";
import { Main } from "~/components/Main";
import { useUser } from "~/features/auth/core/user";
import { HowToLinkPopover } from "~/features/top-search/components/HowToLinkPopover";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { existingImage } from "~/form/image-field";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import type { NoArgsQueryData } from "~/utils/types";
import { PRESET_COLORS } from "../../tier-list-maker/tier-list-maker-constants";
import * as queries from "../api/user-card-edit-queries";
import * as mutations from "../api/user-card-mutations";
import { useUserCardsStore } from "../UserCardsProvider";
import { updateUserCardSchema } from "../user-card-schemas";
import { userCardEditSearchParams } from "../user-card-search-params";
import { isValidUnverifiedXp } from "../user-card-utils";
import styles from "./user-card.edit.module.css";

export const route = defineFileRoute("/user-card/edit", {
	preload: () => void queries.userCardEditForm(),
});

export const handle: SendouRouteHandle = {
	i18n: ["user"],
};

type UserCardEditFormData = NoArgsQueryData<typeof queries.userCardEditForm>;

export default function UserCardEditPage() {
	const { t } = useTranslation(["user"]);
	const user = useUser();
	const cards = useUserCardsStore();
	const data = createMemo(() => queries.userCardEditForm());
	const [returnTo] = useSearchParam(userCardEditSearchParams, "returnTo");

	useMetaTags(() => ({ title: "Edit user card" }));

	return (
		<Main halfWidth>
			<div class="stack md">
				<div>
					<h2 class="text-lg">{t("user:card.edit.title")}</h2>
					{!data().hasLinkedPlayer ? <HowToLinkPopover /> : null}
				</div>
				<SendouForm
					schema={updateUserCardSchema}
					mutation={mutations.updateUserCard}
					defaultValues={{ ...defaultValues(data()), returnTo: returnTo() }}
					onSuccess={() => {
						const viewer = user();
						if (viewer) cards.refresh(viewer.id);
					}}
				>
					<CardEditFields
						isSupporter={data().isSupporter}
						presentStats={data().presentStats}
					/>
				</SendouForm>
			</div>
		</Main>
	);
}

function defaultValues(data: UserCardEditFormData) {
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

function CardEditFields(props: {
	isSupporter: boolean;
	presentStats: UserCardEditFormData["presentStats"];
}) {
	const { t } = useTranslation(["user"]);
	const { values } = useFormFieldContext();

	const bannerType = () => values().bannerType as "COLOR" | "STAGE" | "URL";

	return (
		<div class="stack md">
			<FormField name="shortBio" />
			<FormField name="bannerType" />
			{bannerType() === "COLOR" ? <BannerColorField /> : null}
			{bannerType() === "STAGE" ? <FormField name="bannerStageId" /> : null}
			{bannerType() === "URL" ? (
				props.isSupporter ? (
					<FormField name="bannerImage" />
				) : (
					<p class={styles.supporterOnly}>
						{t("user:card.edit.supporterOnlyBanner")}
					</p>
				)
			) : null}
			<FormField name="xpDivision" />
			<FormField name="unverifiedXpPoints" />
			{props.presentStats.includes("XP") ? <FormField name="hideXp" /> : null}
			{props.presentStats.includes("DIV") ? <FormField name="hideDiv" /> : null}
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

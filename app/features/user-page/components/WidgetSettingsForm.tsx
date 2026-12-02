import { useTranslation } from "react-i18next";
import { useLoaderData } from "react-router";
import type { Tables } from "~/db/tables";
import { BADGE } from "~/features/badges/badges-constants";
import { SMALL_TROPHIES_PER_DISPLAY_PAGE } from "~/features/trophies/trophies-constants";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	getWidgetFormSchema,
	TIMEZONE_OPTIONS,
} from "../core/widgets/widget-form-schemas";
import type { loader } from "../loaders/u.$identifier.edit-widgets.server";
import { SENS_OPTIONS, USER } from "../user-page-constants";
import { GameBadgeSelectField } from "./GameBadgeSelectField";

export function WidgetSettingsForm({
	widget,
	onSettingsChange,
	saveAttempted,
}: {
	widget: Tables["UserWidget"]["widget"];
	onSettingsChange: (widgetId: string, settings: unknown) => void;
	saveAttempted: boolean;
}) {
	const schema = getWidgetFormSchema(widget.id);

	if (!schema) {
		return null;
	}

	return (
		<WidgetSettingsFormInner
			widget={widget}
			schema={schema}
			onSettingsChange={onSettingsChange}
			saveAttempted={saveAttempted}
		/>
	);
}

function WidgetSettingsFormInner({
	widget,
	schema,
	onSettingsChange,
	saveAttempted,
}: {
	widget: Tables["UserWidget"]["widget"];
	schema: ReturnType<typeof getWidgetFormSchema>;
	onSettingsChange: (widgetId: string, settings: unknown) => void;
	saveAttempted: boolean;
}) {
	if (!schema) return null;

	const handleApply = (values: unknown) => {
		onSettingsChange(widget.id, values);
	};

	const defaultValues = widget.settings ?? {};

	return (
		<SendouForm
			key={String(saveAttempted)}
			schema={schema}
			defaultValues={defaultValues}
			mode="client"
			onApply={handleApply}
			saveAttempted={saveAttempted}
			className="stack md"
		>
			<WidgetFormFields widgetId={widget.id} />
		</SendouForm>
	);
}

function WidgetFormFields({ widgetId }: { widgetId: string }) {
	switch (widgetId) {
		case "bio":
		case "bio-md":
			return <FormField name="bio" />;
		case "x-rank-peaks":
			return <FormField name="division" />;
		case "timezone":
			return <FormField name="timezone" options={TIMEZONE_OPTIONS} />;
		case "favorite-stage":
			return <FormField name="stageId" />;
		case "peak-xp-unverified":
			return (
				<div className="stack md">
					<FormField name="peakXp" />
					<FormField name="division" />
				</div>
			);
		case "peak-xp-weapon":
			return <FormField name="weaponSplId" />;
		case "weapon-pool":
			return <FormField name="weaponPool" />;
		case "custom-kits":
			return <FormField name="kits" />;
		case "sens":
			return <SensFields />;
		case "art":
			return <FormField name="source" />;
		case "links":
			return <FormField name="links" />;
		case "tier-list":
			return <FormField name="searchParams" />;
		case "countdown":
			return (
				<div className="stack md">
					<FormField name="title" />
					<FormField name="date" />
				</div>
			);
		case "markdown":
			return <FormField name="content" />;
		case "placement-results":
		case "lobby-results":
			return <FormField name="showTotal" />;
		case "trophies-owned":
			return <TrophySettingsFields />;
		case "trophies-authored":
			return <FavoriteAuthoredTrophiesField />;
		case "badges-owned":
			return <FavoriteBadgesField />;
		case "game-badges":
			return (
				<FormField name="badgeIds">
					{(props: CustomFieldRenderProps) => (
						<GameBadgeSelectField
							{...(props as CustomFieldRenderProps<string[]>)}
							maxCount={USER.GAME_BADGES_MAX}
						/>
					)}
				</FormField>
			);
		case "game-badges-small":
			return (
				<FormField name="badgeIds">
					{(props: CustomFieldRenderProps) => (
						<GameBadgeSelectField
							{...(props as CustomFieldRenderProps<string[]>)}
							maxCount={USER.GAME_BADGES_SMALL_MAX}
						/>
					)}
				</FormField>
			);
		default:
			return null;
	}
}

function FavoriteBadgesField() {
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	return (
		<FormField
			name="favoriteBadgeIds"
			options={data.ownedBadges}
			maxCount={isSupporter ? BADGE.SMALL_BADGES_PER_DISPLAY_PAGE + 1 : 1}
		/>
	);
}

function TrophySettingsFields() {
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	return (
		<div className="stack md">
			{isSupporter && data.ownedTrophies.length >= 2 ? (
				<FormField
					name="favoriteTrophyIds"
					options={data.ownedTrophies}
					maxCount={SMALL_TROPHIES_PER_DISPLAY_PAGE}
				/>
			) : null}
			<FormField name="hiddenTrophyIds" options={data.ownedTrophies} />
		</div>
	);
}

function FavoriteAuthoredTrophiesField() {
	const { t } = useTranslation(["user"]);
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	if (!isSupporter) {
		return (
			<p className="text-sm text-lighter">
				{t("user:widgets.favoriteTrophiesSupporterOnly")}
			</p>
		);
	}

	return (
		<FormField
			name="favoriteTrophyIds"
			options={data.authoredTrophies}
			maxCount={SMALL_TROPHIES_PER_DISPLAY_PAGE}
		/>
	);
}

function SensFields() {
	const { t } = useTranslation(["user"]);
	const { values, setValue, onFieldChange } = useFormFieldContext();

	const motionSens = (values.motionSens as number | null) ?? null;
	const stickSens = (values.stickSens as number | null) ?? null;

	const rawSensToString = (sens: number) =>
		`${sens > 0 ? "+" : ""}${sens / 10}`;

	const handleMotionSensChange = (sens: number | null) => {
		setValue("motionSens", sens);
		onFieldChange?.("motionSens", sens);
	};

	const handleStickSensChange = (sens: number | null) => {
		setValue("stickSens", sens);
		onFieldChange?.("stickSens", sens);
	};

	return (
		<div className="stack md">
			<FormField name="controller" />

			<div className="stack horizontal md">
				<div>
					<label htmlFor="motionSens">{t("user:motionSens")}</label>
					<select
						id="motionSens"
						value={motionSens ?? ""}
						onChange={(e) =>
							handleMotionSensChange(
								e.target.value === "" ? null : Number(e.target.value),
							)
						}
					>
						<option value="">{"-"}</option>
						{SENS_OPTIONS.map((sens) => (
							<option key={sens} value={sens}>
								{rawSensToString(sens)}
							</option>
						))}
					</select>
				</div>

				<div>
					<label htmlFor="stickSens">{t("user:stickSens")}</label>
					<select
						id="stickSens"
						value={stickSens ?? ""}
						onChange={(e) =>
							handleStickSensChange(
								e.target.value === "" ? null : Number(e.target.value),
							)
						}
					>
						<option value="">{"-"}</option>
						{SENS_OPTIONS.map((sens) => (
							<option key={sens} value={sens}>
								{rawSensToString(sens)}
							</option>
						))}
					</select>
				</div>
			</div>
		</div>
	);
}

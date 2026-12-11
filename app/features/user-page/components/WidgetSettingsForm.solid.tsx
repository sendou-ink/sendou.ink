// twin-of: WidgetSettingsForm.tsx@3639e6fddbf4
import { For, Match, Show, Switch } from "solid-js";
import type { Tables } from "~/db/tables";
import { BADGE } from "~/features/badges/badges-constants";
import { SMALL_TROPHIES_PER_DISPLAY_PAGE } from "~/features/trophies/trophies-constants";
import { type CustomFieldRenderProps, FormField } from "~/form/FormField";
import { SendouForm, useFormFieldContext } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	getWidgetFormSchema,
	TIMEZONE_OPTIONS,
} from "../core/widgets/widget-form-schemas";
import type { loader } from "../loaders/u.$identifier.edit-widgets.server";
import { SENS_OPTIONS, USER } from "../user-page-constants";
import { GameBadgeSelectField } from "./GameBadgeSelectField";

export function WidgetSettingsForm(props: {
	widget: Tables["UserWidget"]["widget"];
	onSettingsChange: (widgetId: string, settings: unknown) => void;
	saveAttempted: boolean;
}) {
	const schema = () => getWidgetFormSchema(props.widget.id);

	const handleApply = (values: unknown) => {
		props.onSettingsChange(props.widget.id, values);
	};

	return (
		<Show when={schema()} keyed>
			{(widgetSchema) => (
				// remounted when a save is attempted, so the form shows its errors
				<Show when={String(props.saveAttempted)} keyed>
					{(saveAttempted) => (
						<SendouForm
							schema={widgetSchema}
							defaultValues={props.widget.settings ?? {}}
							mode="client"
							onApply={handleApply}
							saveAttempted={saveAttempted === "true"}
							class="stack md"
						>
							<WidgetFormFields widgetId={props.widget.id} />
						</SendouForm>
					)}
				</Show>
			)}
		</Show>
	);
}

function WidgetFormFields(props: { widgetId: string }) {
	return (
		<Switch>
			<Match when={props.widgetId === "bio" || props.widgetId === "bio-md"}>
				<FormField name="bio" />
			</Match>
			<Match when={props.widgetId === "x-rank-peaks"}>
				<FormField name="division" />
			</Match>
			<Match when={props.widgetId === "timezone"}>
				<FormField name="timezone" options={TIMEZONE_OPTIONS} />
			</Match>
			<Match when={props.widgetId === "favorite-stage"}>
				<FormField name="stageId" />
			</Match>
			<Match when={props.widgetId === "peak-xp-unverified"}>
				<div class="stack md">
					<FormField name="peakXp" />
					<FormField name="division" />
				</div>
			</Match>
			<Match when={props.widgetId === "peak-xp-weapon"}>
				<FormField name="weaponSplId" />
			</Match>
			<Match when={props.widgetId === "weapon-pool"}>
				<FormField name="weaponPool" />
			</Match>
			<Match when={props.widgetId === "custom-kits"}>
				<FormField name="kits" />
			</Match>
			<Match when={props.widgetId === "sens"}>
				<SensFields />
			</Match>
			<Match when={props.widgetId === "art"}>
				<FormField name="source" />
			</Match>
			<Match when={props.widgetId === "links"}>
				<FormField name="links" />
			</Match>
			<Match when={props.widgetId === "tier-list"}>
				<FormField name="searchParams" />
			</Match>
			<Match when={props.widgetId === "countdown"}>
				<div class="stack md">
					<FormField name="title" />
					<FormField name="date" />
				</div>
			</Match>
			<Match when={props.widgetId === "markdown"}>
				<FormField name="content" />
			</Match>
			<Match
				when={
					props.widgetId === "placement-results" ||
					props.widgetId === "lobby-results"
				}
			>
				<FormField name="showTotal" />
			</Match>
			<Match when={props.widgetId === "trophies-owned"}>
				<TrophySettingsFields />
			</Match>
			<Match when={props.widgetId === "trophies-authored"}>
				<FavoriteAuthoredTrophiesField />
			</Match>
			<Match when={props.widgetId === "badges-owned"}>
				<FavoriteBadgesField />
			</Match>
			<Match when={props.widgetId === "game-badges"}>
				<FormField name="badgeIds">
					{(fieldProps: CustomFieldRenderProps) => (
						<GameBadgeSelectField
							{...(fieldProps as CustomFieldRenderProps<string[]>)}
							maxCount={USER.GAME_BADGES_MAX}
						/>
					)}
				</FormField>
			</Match>
			<Match when={props.widgetId === "game-badges-small"}>
				<FormField name="badgeIds">
					{(fieldProps: CustomFieldRenderProps) => (
						<GameBadgeSelectField
							{...(fieldProps as CustomFieldRenderProps<string[]>)}
							maxCount={USER.GAME_BADGES_SMALL_MAX}
						/>
					)}
				</FormField>
			</Match>
		</Switch>
	);
}

function FavoriteBadgesField() {
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	return (
		<FormField
			name="favoriteBadgeIds"
			options={data.ownedBadges}
			maxCount={isSupporter() ? BADGE.SMALL_BADGES_PER_DISPLAY_PAGE + 1 : 1}
		/>
	);
}

function TrophySettingsFields() {
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");

	return (
		<div class="stack md">
			{isSupporter() && data.ownedTrophies.length >= 2 ? (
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

	return (
		<Show
			when={isSupporter()}
			fallback={
				<p class="text-sm text-lighter">
					{t("user:widgets.favoriteTrophiesSupporterOnly")}
				</p>
			}
		>
			<FormField
				name="favoriteTrophyIds"
				options={data.authoredTrophies}
				maxCount={SMALL_TROPHIES_PER_DISPLAY_PAGE}
			/>
		</Show>
	);
}

function SensFields() {
	const { t } = useTranslation(["user"]);
	const { values, setValue, onFieldChange } = useFormFieldContext();

	const motionSens = () => (values().motionSens as number | null) ?? null;
	const stickSens = () => (values().stickSens as number | null) ?? null;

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
		<div class="stack md">
			<FormField name="controller" />

			<div class="stack horizontal md">
				<div>
					<label for="motionSens">{t("user:motionSens")}</label>
					<select
						id="motionSens"
						value={String(motionSens() ?? "")}
						onChange={(e) =>
							handleMotionSensChange(
								e.currentTarget.value === ""
									? null
									: Number(e.currentTarget.value),
							)
						}
					>
						<option value="" selected={motionSens() === null}>
							{"-"}
						</option>
						<For each={SENS_OPTIONS}>
							{(sens) => (
								<option value={sens} selected={motionSens() === sens}>
									{rawSensToString(sens)}
								</option>
							)}
						</For>
					</select>
				</div>

				<div>
					<label for="stickSens">{t("user:stickSens")}</label>
					<select
						id="stickSens"
						value={String(stickSens() ?? "")}
						onChange={(e) =>
							handleStickSensChange(
								e.currentTarget.value === ""
									? null
									: Number(e.currentTarget.value),
							)
						}
					>
						<option value="" selected={stickSens() === null}>
							{"-"}
						</option>
						<For each={SENS_OPTIONS}>
							{(sens) => (
								<option value={sens} selected={stickSens() === sens}>
									{rawSensToString(sens)}
								</option>
							)}
						</For>
					</select>
				</div>
			</div>
		</div>
	);
}

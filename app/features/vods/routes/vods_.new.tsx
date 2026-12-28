import { defineFileRoute } from "@solidjs/router/fs";
import {
	createEffect,
	createMemo,
	createSignal,
	onSettled,
	Repeat,
	Show,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { UserSearch } from "~/components/elements/UserSearch";
import { Image } from "~/components/Image";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { WeaponSelect } from "~/components/WeaponSelect";
import { YouTubeEmbed } from "~/components/YouTubeEmbed";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import {
	type PrefillVodMatch,
	prefillVodMatches,
} from "~/features/scanner-ingest/core/VodMatches";
import type { IngestVodPrefill } from "~/features/scanner-ingest/scanner-ingest-vod-schemas";
import type { ArrayItemRenderContext, CustomFieldRenderProps } from "~/form";
import {
	FormField as FormFieldComponent,
	type TypedFormFieldComponent,
} from "~/form/FormField";
import { FormFieldMessages } from "~/form/fields/FormFieldWrapper";
import type { WeaponPoolItem } from "~/form/fields/WeaponPoolFormField";
import {
	SendouForm,
	useFormValue,
	useOptionalFormFieldContext,
} from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useRecentlyReportedWeapons } from "~/hooks/useRecentlyReportedWeapons";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId, StageId } from "~/modules/in-game-lists/types";
import { useHasRole } from "~/modules/permissions/hooks";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import { formatDuration } from "~/utils/duration";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { navIconUrl, SCANNER_PAGE } from "~/utils/urls";
import { Alert } from "../../../components/Alert";
import * as mutations from "../api/vod-mutations";
import * as queries from "../api/vod-queries";
import { vodFormBaseSchema } from "../vods-schemas";
import { vodsNewSearchParams } from "../vods-search-params";
import { extractYoutubeIdFromVideoUrl } from "../vods-utils";
import styles from "./vods_.new.module.css";

export const route = defineFileRoute("/vods/new", {
	preload: ({ location }) => {
		const { vod } = vodsNewSearchParams.parse(
			new URLSearchParams(location.search),
		);
		void queries.vodToEdit(vod);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["vods", "calendar"],
};

export default function NewVodPage() {
	const isVideoAdder = useHasRole("VIDEO_ADDER");
	const searchParams = useLocationSearchParams(vodsNewSearchParams);
	const vodToEdit = createMemo(() => queries.vodToEdit(searchParams().vod));
	const ingest = () =>
		searchParams().vod === null ? searchParams().ingest : null;
	const { t } = useTranslation(["vods"]);
	const [player, setPlayer] = createSignal<YT.Player | null>(null);

	useMetaTags(() => ({ title: "New VOD", image: ogPageImage("vods") }));

	const defaultValues = () =>
		vodToEdit()
			? vodToEditToFormValues(vodToEdit()!)
			: ingest()
				? ingestToFormValues(ingest()!)
				: {
						type: "TOURNAMENT" as const,
						teamSize: "4" as const,
						pov: { type: "USER" as const },
						matches: [
							{
								mode: "SZ" as const,
								stageId: 1 as StageId,
								startsAt: "",
								weapon: undefined as MainWeaponId | undefined,
								weaponsTeamOne: [] as WeaponPoolItem[],
								weaponsTeamTwo: [] as WeaponPoolItem[],
							},
						],
					};

	return (
		<Show
			when={isVideoAdder() || vodToEdit()}
			fallback={
				<Main class="stack items-center">
					<Alert variation="WARNING">
						<Trans
							t={t as (key: string) => string}
							i18nKey="vods:gainPerms"
							components={{
								helpdeskLink: (text) => (
									<a href={helpdeskNewPage({ category: "REQUEST_ROLE" })}>
										{text}
									</a>
								),
							}}
						/>
					</Alert>
				</Main>
			}
		>
			<Main halfWidth class={styles.layout}>
				{!vodToEdit() && !ingest() ? (
					<div class={styles.scannerBanner}>
						<Image
							path={navIconUrl("scanner")}
							alt=""
							size={24}
							containerClassName={styles.scannerBannerIcon}
						/>
						<span>
							<Trans
								t={t as (key: string) => string}
								i18nKey="vods:scannerBanner"
								components={{
									scannerLink: (text) => <a href={SCANNER_PAGE}>{text}</a>,
								}}
							/>
						</span>
					</div>
				) : null}
				<SendouForm
					title={
						vodToEdit()
							? t("vods:forms.title.edit")
							: t("vods:forms.title.create")
					}
					schema={vodFormBaseSchema}
					mutation={mutations.saveVod}
					defaultValues={defaultValues()}
				>
					<YouTubeEmbedWrapper onPlayerReady={(p) => setPlayer(() => p)} />
					<VodFormFields player={player()} />
				</SendouForm>
			</Main>
		</Show>
	);
}

function vodToEditToFormValues(vodToEdit: queries.VodToEdit) {
	const teamSize = vodToEdit.teamSize ?? 4;
	const isCast = vodToEdit.type === "CAST";

	return {
		vodToEditId: vodToEdit.id,
		youtubeUrl: vodToEdit.youtubeUrl,
		title: vodToEdit.title,
		date: vodToEdit.date,
		type: vodToEdit.type,
		teamSize: String(teamSize) as "1" | "2" | "3" | "4",
		pov: vodToEdit.pov,
		matches: vodToEdit.matches.map((match) => ({
			startsAt: match.startsAt,
			mode: match.mode,
			stageId: match.stageId as StageId,
			weapon: isCast ? undefined : (match.weapons[0] ?? undefined),
			weaponsTeamOne: isCast
				? match.weapons
						.slice(0, teamSize)
						.map((id: MainWeaponId) => ({ id, isFavorite: false }))
				: [],
			weaponsTeamTwo: isCast
				? match.weapons
						.slice(teamSize)
						.map((id: MainWeaponId) => ({ id, isFavorite: false }))
				: [],
		})),
	};
}

/**
 * Prefill from the emberz VoD parser's `ingest` param; what the detectors missed stays at the blank
 * defaults. CAST weapons are alpha's four slots then bravo's, unread slots dropped so the empty
 * required selects surface them. A non-CAST VoD takes the POV player's weapon when their seat is known.
 */
function ingestToFormValues(ingest: IngestVodPrefill) {
	const teamSize = 4;
	const isCast = ingest.type === "CAST";

	return {
		type: ingest.type ?? ("TOURNAMENT" as const),
		teamSize: "4" as const,
		pov: { type: "USER" as const },
		matches: prefillVodMatches(ingest.matches).map((match) => ({
			startsAt: formatDuration(match.startsAt),
			mode: match.mode ?? ("SZ" as const),
			stageId: (match.stageId ?? 1) as StageId,
			weapon: isCast
				? undefined
				: ((match.povWeapon ?? undefined) as MainWeaponId | undefined),
			weaponsTeamOne: isCast
				? weaponPoolFromPrefill(match.weapons.slice(0, teamSize))
				: ([] as WeaponPoolItem[]),
			weaponsTeamTwo: isCast
				? weaponPoolFromPrefill(match.weapons.slice(teamSize, teamSize * 2))
				: ([] as WeaponPoolItem[]),
		})),
	};
}

function weaponPoolFromPrefill(
	weapons: PrefillVodMatch["weapons"],
): WeaponPoolItem[] {
	return weapons
		.filter((id): id is MainWeaponId => id !== null)
		.map((id) => ({ id, isFavorite: false }));
}

function YouTubeEmbedWrapper(props: {
	onPlayerReady: (player: YT.Player) => void;
}) {
	const floatWidth = useFloatingEmbedWidth();
	const youtubeUrl = useFormValue("youtubeUrl");
	const videoId = createMemo(() => {
		const url = youtubeUrl() as string | undefined;
		if (!url) return null;

		return extractYoutubeIdFromVideoUrl(url);
	});

	return (
		<Show when={videoId()}>
			{(id) => (
				<div
					class={[
						styles.embedRail,
						{ [styles.floating]: Boolean(floatWidth()) },
					]}
					style={floatWidth() ? { width: `${floatWidth()}px` } : undefined}
				>
					<div class={styles.embedContainer}>
						<YouTubeEmbed
							id={id()}
							enableApi
							onPlayerReady={props.onPlayerReady}
						/>
					</div>
				</div>
			)}
		</Show>
	);
}

const EMBED_RAIL_GAP = 24; // mirrors var(--s-6)
const EMBED_FLOAT_WIDTHS = [400, 320] as const;

/**
 * Widest embed width the form's left margin fits, or `null` to leave it in flow. Measures the
 * actual margin since a media query can't see the collapsed side nav or open chat sidebar.
 */
function useFloatingEmbedWidth() {
	const [leftMargin, setLeftMargin] = createSignal(0);

	onSettled(() => {
		const container = document.querySelector("main")?.parentElement;
		if (!container) return;

		const measure = () => {
			// read fresh: during an in-app navigation the first one is still the page left
			const main = container.querySelector("main");
			if (!main) return;

			setLeftMargin(
				main.getBoundingClientRect().left -
					container.getBoundingClientRect().left,
			);
		};

		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(container);

		return () => observer.disconnect();
	});

	return () =>
		EMBED_FLOAT_WIDTHS.find(
			(width) => leftMargin() >= width + EMBED_RAIL_GAP,
		) ?? null;
}

/** The form's `FormField`, typed to the VoD schema (what the form's render function hands out). */
const FormField = FormFieldComponent as TypedFormFieldComponent<
	typeof vodFormBaseSchema.entries
>;

function VodFormFields(props: { player: YT.Player | null }) {
	const videoType = useFormValue("type") as () => string;
	const currentTime = usePlayerTime(() => props.player);

	return (
		<>
			<FormField name="youtubeUrl" />
			<FormField name="title" />
			<FormField name="date" />
			<FormField name="type" />

			{videoType() === "CAST" ? <TeamSizeField /> : <PovFormField />}

			<FormField name="matches">
				{(ctx: ArrayItemRenderContext) => (
					<MatchFieldsetContent
						index={ctx.index}
						itemName={ctx.itemName}
						values={ctx.values as unknown as MatchFieldValues}
						setItemField={
							ctx.setItemField as <K extends keyof MatchFieldValues>(
								field: K,
								value: MatchFieldValues[K],
							) => void
						}
						canRemove={ctx.canRemove}
						remove={ctx.remove}
						currentTime={currentTime()}
						videoType={videoType()}
					/>
				)}
			</FormField>
		</>
	);
}

function TeamSizeField() {
	const context = useOptionalFormFieldContext();

	// the weapon count per match is tied to the team size
	const clearMatchWeapons = () => {
		context?.setValueFromPrev("matches", (prev) =>
			((prev ?? []) as Array<Record<string, unknown>>).map((match) => ({
				...match,
				weaponsTeamOne: [],
				weaponsTeamTwo: [],
			})),
		);
	};

	return <FormField name="teamSize" onValueChange={clearMatchWeapons} />;
}

type PovValue =
	| { type: "USER"; userId?: number }
	| { type: "NAME"; name?: string }
	| undefined;

function PovFormField() {
	return (
		<FormField name="pov">
			{(fieldProps: CustomFieldRenderProps) => (
				<PovFieldContent {...fieldProps} />
			)}
		</FormField>
	);
}

function PovFieldContent(props: CustomFieldRenderProps) {
	const { t } = useTranslation(["vods", "calendar"]);

	const povValue = () => props.value as PovValue;
	const asPlainInput = () => povValue()?.type === "NAME";

	const toggleInputType = () => {
		if (asPlainInput()) {
			props.onChange({ type: "USER", userId: undefined });
		} else {
			props.onChange({ type: "NAME", name: "" });
		}
	};

	return (
		<Show when={povValue()}>
			<div class={styles.povField}>
				{asPlainInput() ? (
					<>
						<Label required for={props.name}>
							{t("vods:forms.title.pov")}
						</Label>
						<input
							id={props.name}
							value={(povValue() as { name?: string }).name ?? ""}
							onInput={(e) => {
								props.onChange({ type: "NAME", name: e.currentTarget.value });
							}}
						/>
					</>
				) : (
					<UserSearch
						label={t("vods:forms.title.pov")}
						isRequired
						name="pov-user"
						initialUserId={(povValue() as { userId?: number }).userId}
						onChange={(newUser) =>
							props.onChange({
								type: "USER",
								userId: newUser?.id,
							})
						}
					/>
				)}
				<SendouButton
					size="small"
					variant="minimal"
					onClick={toggleInputType}
					class="mt-2"
				>
					{asPlainInput()
						? t("calendar:forms.team.player.addAsUser")
						: t("calendar:forms.team.player.addAsText")}
				</SendouButton>
				<FormFieldMessages name={props.name} error={props.error} />
			</div>
		</Show>
	);
}

interface MatchFieldValues {
	startsAt: string;
	mode: string;
	stageId: StageId;
	weapon: MainWeaponId | null;
	weaponsTeamOne: WeaponPoolItem[];
	weaponsTeamTwo: WeaponPoolItem[];
}

type MatchFieldsetContentProps = ArrayItemRenderContext<MatchFieldValues> & {
	/** Where the embedded video is at, empty until known. */
	currentTime: string;
	videoType: string;
};

function MatchFieldsetContent(props: MatchFieldsetContentProps) {
	const { t } = useTranslation(["vods", "common"]);
	const previousMatch = useFormValue(() => `matches[${props.index - 1}]`);
	const previousWeapons = () =>
		(previousMatch() ?? null) as MatchFieldValues | null;

	return (
		<>
			<div class="stack horizontal sm items-center justify-between">
				<div class="text-md font-semi-bold">
					{t("vods:gameCount", { count: props.index + 1 })}
				</div>
				{props.canRemove ? (
					<SendouButton
						size="small"
						variant="minimal-destructive"
						onClick={() => props.remove()}
					>
						{t("common:actions.remove")}
					</SendouButton>
				) : null}
			</div>

			<div class="stack md mt-4">
				<div>
					<FormField name={`${props.itemName}.startsAt`} />
					{props.currentTime ? (
						<SendouButton
							variant="minimal"
							size="miniscule"
							onClick={() => props.setItemField("startsAt", props.currentTime)}
							class="mt-2"
						>
							{t("vods:forms.action.setAsCurrent", { time: props.currentTime })}
						</SendouButton>
					) : null}
				</div>

				<FormField name={`${props.itemName}.mode`} />

				<FormField name={`${props.itemName}.stageId`} />

				<WeaponsField
					index={props.index}
					itemName={props.itemName}
					matchValues={props.values}
					setItemField={props.setItemField}
					videoType={props.videoType}
					previousWeapons={previousWeapons()}
				/>
			</div>
		</>
	);
}

function WeaponsField(props: {
	index: number;
	itemName: string;
	matchValues: MatchFieldValues;
	setItemField: <K extends keyof MatchFieldValues>(
		field: K,
		value: MatchFieldValues[K],
	) => void;
	videoType: string;
	previousWeapons: MatchFieldValues | null;
}) {
	const { t } = useTranslation(["vods", "forms"]);
	const teamSizeValue = useFormValue("teamSize");
	const teamSize = () =>
		teamSizeValue() ? Number(teamSizeValue() as string) : 4;
	const { recentlyReportedWeapons, addRecentlyReportedWeapon } =
		useRecentlyReportedWeapons();
	const context = useOptionalFormFieldContext();
	const weaponFieldName = () => `${props.itemName}.weapon`;
	const serverError = (name: string) => context?.serverErrors()[name];

	const setWeapon = (value: MainWeaponId | null) => {
		props.setItemField("weapon", value);
		context?.clearServerError(weaponFieldName());
		if (typeof value === "number") addRecentlyReportedWeapon(value);
	};

	const setTeamWeapon = (
		team: "weaponsTeamOne" | "weaponsTeamTwo",
		weaponIdx: number,
		value: MainWeaponId | null,
	) => {
		const currentPool = [...(props.matchValues[team] || [])];
		if (typeof value === "number") {
			currentPool[weaponIdx] = { id: value, isFavorite: false };
		} else {
			currentPool.splice(weaponIdx, 1);
		}
		props.setItemField(team, currentPool);
		context?.clearServerError(`${props.itemName}.${team}`);
		if (typeof value === "number") addRecentlyReportedWeapon(value);
	};

	const copyFromPrevious = () => {
		const previousWeapons = props.previousWeapons;
		if (!previousWeapons) return;

		if (props.videoType === "CAST") {
			props.setItemField("weaponsTeamOne", [...previousWeapons.weaponsTeamOne]);
			props.setItemField("weaponsTeamTwo", [...previousWeapons.weaponsTeamTwo]);
		} else {
			props.setItemField("weapon", previousWeapons.weapon);
		}
	};

	const hasPreviousWeapons = () => {
		const previousWeapons = props.previousWeapons;
		if (!previousWeapons) return false;

		return props.videoType === "CAST"
			? previousWeapons.weaponsTeamOne.length > 0 ||
					previousWeapons.weaponsTeamTwo.length > 0
			: previousWeapons.weapon !== null;
	};

	return (
		<div>
			{props.videoType === "CAST" ? (
				<div>
					<TeamWeaponSelects
						name={`${props.itemName}.weaponsTeamOne`}
						error={serverError(`${props.itemName}.weaponsTeamOne`)}
						label={t("forms:labels.vodWeaponsTeamOne")}
						teamSize={teamSize()}
						matchIndex={props.index}
						teamNumber={1}
						weapons={props.matchValues.weaponsTeamOne}
						quickSelectWeaponsIds={recentlyReportedWeapons()}
						onChange={(weaponIdx, weaponId) =>
							setTeamWeapon("weaponsTeamOne", weaponIdx, weaponId)
						}
					/>
					<TeamWeaponSelects
						name={`${props.itemName}.weaponsTeamTwo`}
						error={serverError(`${props.itemName}.weaponsTeamTwo`)}
						label={t("forms:labels.vodWeaponsTeamTwo")}
						teamSize={teamSize()}
						matchIndex={props.index}
						teamNumber={2}
						weapons={props.matchValues.weaponsTeamTwo}
						quickSelectWeaponsIds={recentlyReportedWeapons()}
						onChange={(weaponIdx, weaponId) =>
							setTeamWeapon("weaponsTeamTwo", weaponIdx, weaponId)
						}
						class="mt-4"
					/>
				</div>
			) : (
				<div>
					<WeaponSelect
						label={t("forms:labels.vodWeapon")}
						isRequired
						testId={`match-${props.index}-weapon`}
						value={props.matchValues.weapon}
						quickSelectWeaponsIds={recentlyReportedWeapons()}
						onChange={setWeapon}
					/>
					<FormFieldMessages
						name={weaponFieldName()}
						error={serverError(weaponFieldName())}
					/>
				</div>
			)}
			{hasPreviousWeapons() ? (
				<SendouButton
					variant="minimal"
					size="miniscule"
					onClick={copyFromPrevious}
					class="mt-2"
				>
					{t("vods:forms.action.copyFromPrevious")}
				</SendouButton>
			) : null}
		</div>
	);
}

function TeamWeaponSelects(props: {
	name: string;
	error: string | undefined;
	label: string;
	teamSize: number;
	matchIndex: number;
	teamNumber: 1 | 2;
	weapons: WeaponPoolItem[];
	quickSelectWeaponsIds: MainWeaponId[];
	onChange: (weaponIdx: number, weaponId: MainWeaponId | null) => void;
	class?: string;
}) {
	return (
		<div class={props.class}>
			<Label required>{props.label}</Label>
			<div class="stack sm">
				<Repeat count={props.teamSize}>
					{(i) => (
						<WeaponSelect
							isRequired
							testId={`match-${props.matchIndex}-team${props.teamNumber}-weapon-${i}`}
							value={(props.weapons[i]?.id as MainWeaponId) ?? null}
							quickSelectWeaponsIds={props.quickSelectWeaponsIds}
							onChange={(weaponId) => props.onChange(i, weaponId)}
						/>
					)}
				</Repeat>
			</div>
			<FormFieldMessages name={props.name} error={props.error} />
		</div>
	);
}

/** Where the player is at as `formatDuration` text, polled while there is a player. Empty until known. */
function usePlayerTime(player: () => YT.Player | null) {
	const [currentTime, setCurrentTime] = createSignal("");

	createEffect(player, (current) => {
		if (!current) return;

		const interval = setInterval(() => {
			try {
				const time = current.getCurrentTime();
				if (time) {
					setCurrentTime(formatDuration(time));
				}
			} catch {
				// Silently ignore errors when getting current time
			}
		}, 250);

		return () => clearInterval(interval);
	});

	return currentTime;
}

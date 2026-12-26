import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, createSignal, For } from "solid-js";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Image, WeaponImage } from "~/components/Image";
import {
	Check,
	ClipboardCopy,
	Copy,
	SquarePen,
	Trash,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { YouTubeEmbed } from "~/components/YouTubeEmbed";
import { useUser } from "~/features/auth/core/user";
import { newVodPage } from "~/features/vods/vods-urls";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import { useHasPermission } from "~/modules/permissions/hooks";
import { useSearchParam } from "~/modules/search-params/hooks";
import { formatDuration } from "~/utils/duration";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import type { Unpacked } from "~/utils/types";
import {
	modeImageUrl,
	navIconUrl,
	stageImageUrl,
	VODS_PAGE,
	vodVideoPage,
} from "~/utils/urls";
import * as mutations from "../api/vod-mutations";
import * as queries from "../api/vod-queries";
import { PovUser } from "../components/VodPov";
import { vodsVodSearchParams } from "../vods-search-params";
import type { Vod } from "../vods-types";
import { generateYoutubeTimestamps } from "../vods-utils";
import styles from "./vods_.$id.module.css";

export const route = defineFileRoute("/vods/:id", {
	preload: ({ params }) => void queries.vodDetails(params.id),
});

export const handle: SendouRouteHandle = {
	i18n: ["vods"],
	breadcrumb: async ({ match }) => {
		// the page shows the query's error (a missing VoD), the breadcrumbs just leave it out
		const vod = await queries
			.vodDetails(match.params.id as string)
			.catch(() => null);
		if (!vod) return [];

		return [
			{
				imgPath: navIconUrl("vods"),
				href: VODS_PAGE,
				type: "IMAGE",
			},
			{
				text: vod.title,
				href: vodVideoPage(vod.id),
				type: "TEXT",
			},
		];
	},
};

export default function VodPage(props: RouteProps<"/vods/:id">) {
	const [start, setStart] = useSearchParam(vodsVodSearchParams, "start");
	const [autoplay, setAutoplay] = createSignal(false);
	const vod = createMemo(() => queries.vodDetails(props.params.id));
	const deleteVod = useMutation(mutations.deleteVod);
	const { t } = useTranslation(["common", "vods"]);
	const user = useUser();
	const canEdit = useHasPermission(vod, "EDIT");

	useMetaTags(() => ({
		title: vod().title,
		description:
			"Splatoon 3 VoD with timestamps to check out specific weapons as well as map and mode combinations.",
		image: ogPageImage("vods"),
	}));

	return (
		<Main class="stack lg">
			<div class="stack sm">
				{/* a new start remounts the embed */}
				<For each={[start()]}>
					{(embedStart) => (
						<YouTubeEmbed
							id={vod().youtubeId}
							start={embedStart}
							autoplay={autoplay()}
						/>
					)}
				</For>
				<h2 class="text-sm">{vod().title}</h2>
				<div class="stack horizontal justify-between sm">
					<div class="stack horizontal sm items-center min-w-0">
						<PovUser pov={vod().pov} />
						<LocaleTime
							date={vod().youtubePublishedAt}
							options={{
								day: "numeric",
								month: "numeric",
								year: "numeric",
							}}
							class="text-lighter text-xs"
						/>
					</div>

					{canEdit() ? (
						<div class="stack horizontal md">
							{user()?.id === vod().submitterUserId ? (
								<CopyTimestampsButton
									matches={vod().matches}
									type={vod().type}
								/>
							) : null}
							<LinkButton
								to={newVodPage(vod().id)}
								size="small"
								testId="edit-vod-button"
								icon={<SquarePen />}
							>
								{t("common:actions.edit")}
							</LinkButton>
							<FormWithConfirm
								dialogHeading={t("vods:deleteConfirm", {
									title: vod().title,
								})}
								onConfirm={() => void deleteVod(vod().id)}
							>
								<SendouButton
									variant="minimal-destructive"
									size="small"
									type="submit"
									icon={<Trash />}
								>
									{t("common:actions.delete")}
								</SendouButton>
							</FormWithConfirm>
						</div>
					) : null}
				</div>
			</div>
			<div class={styles.matches}>
				<For each={vod().matches} keyed={(match) => match.id}>
					{(match) => (
						<Match
							match={match()}
							setStart={(newStart) => {
								setStart(newStart);
								setAutoplay(true);
								window.scrollTo(0, 0);
							}}
						/>
					)}
				</For>
			</div>
		</Main>
	);
}

function Match(props: {
	match: Unpacked<Vod["matches"]>;
	setStart: (start: number) => void;
}) {
	const { t } = useTranslation(["game-misc", "weapons"]);

	const weapon = () =>
		props.match.weapons.length === 1 ? props.match.weapons[0] : null;
	const weapons = () =>
		props.match.weapons.length > 1 ? props.match.weapons : null;

	const teamSize = () => {
		const allWeapons = weapons();
		return allWeapons ? allWeapons.length / 2 : 0;
	};

	return (
		<div class={styles.match}>
			<Image
				alt=""
				path={stageImageUrl(props.match.stageId)}
				width={120}
				class="rounded"
			/>
			{typeof weapon() === "number" ? (
				<WeaponImage
					weaponSplId={weapon()!}
					variant="badge"
					width={42}
					class={styles.matchWeapon}
					testId={`weapon-img-${weapon()}`}
				/>
			) : null}
			<Image
				path={modeImageUrl(props.match.mode)}
				width={32}
				class={
					weapons() ? `${styles.matchMode} ${styles.cast}` : styles.matchMode
				}
				alt={t(`game-misc:MODE_LONG_${props.match.mode}`)}
				title={t(`game-misc:MODE_LONG_${props.match.mode}`)}
			/>
			{weapons() ? (
				<div class="stack horizontal md">
					<div class={styles.matchWeapons}>
						<For each={weapons()!.slice(0, teamSize())} keyed={false}>
							{(weaponSplId, i) => (
								<WeaponImage
									testId={`weapon-img-${weaponSplId()}-${i}`}
									weaponSplId={weaponSplId()}
									variant="badge"
									width={30}
								/>
							)}
						</For>
					</div>
					<div class={styles.matchWeapons}>
						<For each={weapons()!.slice(teamSize())} keyed={false}>
							{(weaponSplId, i) => (
								<WeaponImage
									testId={`weapon-img-${weaponSplId()}-${i + teamSize()}`}
									weaponSplId={weaponSplId()}
									variant="badge"
									width={30}
								/>
							)}
						</For>
					</div>
				</div>
			) : null}
			<SendouButton
				size="small"
				onClick={() => props.setStart(props.match.startsAt)}
				variant="outlined"
			>
				{formatDuration(props.match.startsAt)}
			</SendouButton>
		</div>
	);
}

function CopyTimestampsButton(props: {
	matches: Vod["matches"];
	type: Vod["type"];
}) {
	const { t } = useTranslation(["vods", "weapons", "game-misc", "common"]);
	const [dialogOpen, setDialogOpen] = createSignal(false);
	const { copyToClipboard, copySuccess, reset } = useCopyToClipboard();
	const [modeFormat, setModeFormat] = createSignal<"short" | "long">("short");
	const [stageFormat, setStageFormat] = createSignal<"short" | "long">("long");

	const timestamps = () =>
		generateYoutubeTimestamps(props.matches, props.type, {
			weaponName: (id) => t(`weapons:MAIN_${id}` as "weapons:MAIN_0"),
			stageName: (id) => {
				const fullName = t(`game-misc:STAGE_${id}` as "game-misc:STAGE_0");
				return stageFormat() === "short" ? shortStageName(fullName) : fullName;
			},
			modeName: (mode) =>
				modeFormat() === "long"
					? t(`game-misc:MODE_LONG_${mode}` as "game-misc:MODE_LONG_SZ")
					: mode,
		});

	const handleCopy = () => copyToClipboard(timestamps());

	return (
		<>
			<SendouButton
				size="small"
				variant="outlined"
				icon={<ClipboardCopy />}
				onClick={() => {
					setDialogOpen(true);
					reset();
				}}
				data-testid="copy-timestamps-button"
			>
				{t("vods:copyTimestamps")}
			</SendouButton>
			<SendouDialog
				isOpen={dialogOpen()}
				onClose={() => setDialogOpen(false)}
				heading={t("vods:copyTimestamps")}
			>
				<div class="stack md">
					<div class="stack horizontal md w-full">
						<label class="flex-same-size">
							{t("vods:copyTimestamps.modeFormat")}
							<FormatSelect value={modeFormat()} onChange={setModeFormat} />
						</label>
						<label class="flex-same-size">
							{t("vods:copyTimestamps.stageFormat")}
							<FormatSelect value={stageFormat()} onChange={setStageFormat} />
						</label>
					</div>
					<textarea
						readonly
						value={timestamps()}
						rows={Math.min(props.matches.length + 2, 15)}
						class="w-full"
					/>
					<p class="text-lighter text-xs">{t("vods:copyTimestamps.help")}</p>
					<SendouButton
						onClick={handleCopy}
						icon={copySuccess() ? <Check /> : <Copy />}
					>
						{copySuccess()
							? t("common:actions.copied")
							: t("common:actions.copyToClipboard")}
					</SendouButton>
				</div>
			</SendouDialog>
		</>
	);
}

function FormatSelect(props: {
	value: "short" | "long";
	onChange: (value: "short" | "long") => void;
}) {
	const { t } = useTranslation(["vods"]);

	return (
		<select
			value={props.value}
			onChange={(e) =>
				props.onChange(e.currentTarget.value as "short" | "long")
			}
		>
			<option value="short" selected={props.value === "short"}>
				{t("vods:copyTimestamps.format.short")}
			</option>
			<option value="long" selected={props.value === "long"}>
				{t("vods:copyTimestamps.format.long")}
			</option>
		</select>
	);
}

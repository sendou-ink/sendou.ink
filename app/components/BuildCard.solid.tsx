// twin-of: BuildCard.tsx@cb0719d026ba
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { createSignal, For, merge, Show } from "solid-js";
import type { Tables } from "~/db/tables";
import { analyzerPage } from "~/features/build-analyzer/analyzer-urls";
import type { BuildWeaponWithTop500Info } from "~/features/builds/builds-types";
import * as Patches from "~/features/builds/core/Patches";
import {
	BuildGraphic,
	type BuildGraphicOwner,
} from "~/features/img-export/components/BuildGraphic";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import { userEditBuildPage } from "~/features/user-page/user-page-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	Ability as AbilityType,
	BuildAbilitiesTuple,
	GearType,
	ModeShort,
} from "~/modules/in-game-lists/types";
import { canonicalWeaponSplId } from "~/modules/in-game-lists/weapon-ids";
import { weaponSlug } from "~/utils/english-weapon-names";
import type { UserWithPlusTier } from "~/utils/kysely.server";
import { gearTypeToInitial } from "~/utils/strings";
import {
	abilityImageUrl,
	gearImageUrl,
	modeImageUrl,
	mySlugify,
	navIconUrl,
	userBuildsPage,
	weaponBuildPage,
} from "~/utils/urls";
import { Avatar } from "./Avatar";
import styles from "./BuildCard.module.css";
import { CircleBackdrop } from "./CircleBackdrop";
import { LinkButton, SendouButton } from "./elements/Button";
import { SendouPopover } from "./elements/Popover";
import { SendouSwitch } from "./elements/Switch";
import { WithTriggerProps } from "./elements/Trigger";
import { FormWithConfirm } from "./FormWithConfirm";
import { Image, WeaponImage } from "./Image";
import {
	Download,
	Lock,
	MessageCircleMore,
	Pencil,
	Trash2,
} from "./icons/lucide";
import { ListLink } from "./ListItem";
import { LocaleTime } from "./LocaleTime";

const MAX_SMALL_WEAPONS = 1;

export interface BuildCardProps {
	build: Pick<
		Tables["Build"],
		| "id"
		| "title"
		| "description"
		| "clothesGearSplId"
		| "headGearSplId"
		| "shoesGearSplId"
		| "updatedAt"
		| "isPrivate"
	> & {
		abilities: BuildAbilitiesTuple;
		modes: ModeShort[] | null;
		weapons: Array<BuildWeaponWithTop500Info>;
	};
	owner?: Pick<UserWithPlusTier, "id" | "username" | "plusTier"> &
		Partial<Pick<BuildGraphicOwner, "customUrl" | "avatar">>;
	/** false when the page already shows the owner (e.g. their own builds page) */
	showOwner?: boolean;
	/** Shown at the end of the owner row */
	ownerAction?: JSX.Element;
	canEdit?: boolean;
}

export function BuildCard(props: BuildCardProps) {
	const merged = merge({ showOwner: true, canEdit: false }, props);
	const { t } = useTranslation([
		"weapons",
		"builds",
		"common",
		"game-misc",
		"forms",
	]);

	const patch = () => Patches.ofTimestamp(props.build.updatedAt);
	const isOwnerShown = () => Boolean(props.owner && merged.showOwner);
	const mainWeapon = () => props.build.weapons[0];
	const otherWeapons = () => props.build.weapons.slice(1);
	const modes = () => props.build.modes;

	return (
		<div class={styles.card} data-testid="build-card">
			<div class={styles.bar}>
				<Show when={modes() && modes()!.length > 0}>
					<div class={styles.modes}>
						<For each={modes()!}>
							{(mode) => (
								<Image
									alt={t(`game-misc:MODE_LONG_${mode}`)}
									title={t(`game-misc:MODE_LONG_${mode}`)}
									path={modeImageUrl(mode)}
									containerClassName={styles.mode}
									class={styles.modeImage}
									testId={`build-mode-${mode}`}
								/>
							)}
						</For>
					</div>
				</Show>
				<Show when={patch()}>
					{(patchName) => (
						<SendouPopover
							trigger={
								<WithTriggerProps>
									{(trigger) => (
										<button type="button" class={styles.patch} {...trigger}>
											{patchName()}
										</button>
									)}
								</WithTriggerProps>
							}
						>
							<LocaleTime
								date={props.build.updatedAt}
								options={{
									day: "numeric",
									month: "long",
									year: "numeric",
								}}
							/>
						</SendouPopover>
					)}
				</Show>
			</div>
			<div class={styles.header}>
				<BuildWeapons
					weapons={isOwnerShown() ? props.build.weapons : [mainWeapon()]}
				/>
				<div class={styles.titleBlock}>
					<div class={styles.title}>
						<h2 class={styles.titleText} data-testid="build-title">
							{props.build.title}
						</h2>
						<Show when={props.build.isPrivate}>
							<SendouPopover
								trigger={
									<WithTriggerProps>
										{(trigger) => (
											<button
												type="button"
												class={styles.privateButton}
												data-testid="build-private"
												aria-label={t("common:build.private")}
												{...trigger}
											>
												<Lock />
											</button>
										)}
									</WithTriggerProps>
								}
							>
								{t("forms:bottomTexts.buildPrivate")}
							</SendouPopover>
						</Show>
					</div>
					<div class={styles.details}>
						<Show
							when={isOwnerShown() ? props.owner : undefined}
							fallback={
								<Show when={otherWeapons().length > 0}>
									<div class={styles.otherWeapons}>
										<For
											each={otherWeapons()}
											keyed={(weapon) => weapon.weaponSplId}
										>
											{(weapon) => (
												<RoundWeaponImage weapon={weapon()} isSmall />
											)}
										</For>
									</div>
								</Show>
							}
						>
							{(owner) => (
								<div class={styles.owner}>
									<a href={userBuildsPage(owner())} class={styles.ownerLink}>
										<Avatar
											user={{ id: owner().id, avatar: owner().avatar ?? null }}
											size="xxxs"
										/>
										<span class="truncate">{owner().username}</span>
									</a>
									<Show when={owner().plusTier}>
										<span class={styles.plusTier}>
											<Image
												path={navIconUrl("plus")}
												alt={t("common:pages.plus")}
												title={t("common:pages.plus")}
												size={14}
											/>
											{owner().plusTier}
										</span>
									</Show>
									{props.ownerAction}
								</div>
							)}
						</Show>
					</div>
				</div>
			</div>
			<div class={styles.gearAbilities}>
				<AbilitiesRowWithGear
					gearType="HEAD"
					abilities={props.build.abilities[0]}
					gearId={props.build.headGearSplId}
				/>
				<AbilitiesRowWithGear
					gearType="CLOTHES"
					abilities={props.build.abilities[1]}
					gearId={props.build.clothesGearSplId}
				/>
				<AbilitiesRowWithGear
					gearType="SHOES"
					abilities={props.build.abilities[2]}
					gearId={props.build.shoesGearSplId}
				/>
			</div>
			<div class={styles.actions}>
				<LinkButton
					to={analyzerPage({
						weaponId: props.build.weapons[0].weaponSplId,
						abilities: props.build.abilities.flat(),
					})}
					shape="circle"
					variant="minimal"
					class={styles.action}
				>
					<Image
						size={20}
						alt={t("common:pages.analyzer")}
						path={navIconUrl("analyzer")}
					/>
				</LinkButton>
				<Show when={props.owner}>
					{(owner) => (
						<BuildImageExportDialog build={props.build} owner={owner()} />
					)}
				</Show>
				<Show when={props.build.description}>
					{(description) => (
						<SendouPopover
							trigger={
								<SendouButton
									shape="circle"
									variant="minimal"
									icon={<MessageCircleMore />}
									class={styles.action}
									aria-label="Description"
								/>
							}
						>
							{description()}
						</SendouPopover>
					)}
				</Show>
				<Show when={merged.canEdit ? props.owner : undefined}>
					{(owner) => (
						<>
							<LinkButton
								shape="circle"
								variant="minimal"
								class={styles.action}
								to={userEditBuildPage(owner(), props.build.id)}
								testId="edit-build"
								icon={<Pencil />}
							/>
							<FormWithConfirm
								dialogHeading={t("builds:deleteConfirm", {
									title: props.build.title,
								})}
								fields={[
									["buildToDeleteId", props.build.id],
									["_action", "DELETE_BUILD"],
								]}
							>
								<SendouButton
									shape="circle"
									icon={<Trash2 />}
									class={clsx(styles.action, styles.actionDestructive)}
									variant="minimal-destructive"
									type="submit"
									testId="delete-build"
								/>
							</FormWithConfirm>
						</>
					)}
				</Show>
			</div>
		</div>
	);
}

function BuildImageExportDialog(props: {
	build: BuildCardProps["build"];
	owner: BuildGraphicOwner;
}) {
	const { t } = useTranslation(["common"]);
	const [showTitle, setShowTitle] = createSignal(true);
	const [showAbilityPoints, setShowAbilityPoints] = createSignal(true);
	const [showAbilityChunks, setShowAbilityChunks] = createSignal(false);

	return (
		<ImageExportDialog
			trigger={
				<SendouButton
					shape="circle"
					variant="minimal"
					icon={<Download />}
					class={styles.action}
					aria-label={t("common:imageExport.export")}
				/>
			}
			heading={t("common:imageExport.export")}
			filename={`build-${mySlugify(props.build.title)}`}
			qrCodePath={analyzerPage({
				weaponId: props.build.weapons[0].weaponSplId,
				abilities: props.build.abilities.flat(),
			})}
			settings={
				<>
					<SendouSwitch isSelected={showTitle()} onChange={setShowTitle}>
						{t("common:imageExport.buildTitle")}
					</SendouSwitch>
					<SendouSwitch
						isSelected={showAbilityPoints()}
						onChange={setShowAbilityPoints}
					>
						{t("common:imageExport.abilityPoints")}
					</SendouSwitch>
					<SendouSwitch
						isSelected={showAbilityChunks()}
						onChange={setShowAbilityChunks}
					>
						{t("common:imageExport.abilityChunks")}
					</SendouSwitch>
				</>
			}
		>
			<BuildGraphic
				build={props.build}
				owner={props.owner}
				showTitle={showTitle()}
				showAbilityPoints={showAbilityPoints()}
				showAbilityChunks={showAbilityChunks()}
			/>
		</ImageExportDialog>
	);
}

function BuildWeapons(props: { weapons: Array<BuildWeaponWithTop500Info> }) {
	const mainWeapon = () => props.weapons[0];
	const otherWeapons = () => props.weapons.slice(1);
	const isOverflowing = () => otherWeapons().length > MAX_SMALL_WEAPONS;
	const shownOtherWeapons = () =>
		isOverflowing()
			? otherWeapons().slice(0, MAX_SMALL_WEAPONS - 1)
			: otherWeapons();

	return (
		<div class={styles.weapons}>
			<RoundWeaponImage weapon={mainWeapon()} />
			<Show when={otherWeapons().length > 0}>
				<div class={styles.smallWeapons}>
					<For
						each={shownOtherWeapons()}
						keyed={(weapon) => weapon.weaponSplId}
					>
						{(weapon) => <RoundWeaponImage weapon={weapon()} isSmall />}
					</For>
					<Show when={isOverflowing()}>
						<SendouPopover
							trigger={
								<WithTriggerProps>
									{(trigger) => (
										<button
											type="button"
											class={styles.moreWeapons}
											aria-label="Show all weapons"
											{...trigger}
										>
											{otherWeapons().length - shownOtherWeapons().length}
										</button>
									)}
								</WithTriggerProps>
							}
						>
							<AllWeaponsList weapons={props.weapons} />
						</SendouPopover>
					</Show>
				</div>
			</Show>
		</div>
	);
}

function AllWeaponsList(props: { weapons: Array<BuildWeaponWithTop500Info> }) {
	const { t } = useTranslation(["weapons"]);

	return (
		<div class={styles.allWeapons}>
			<For each={props.weapons} keyed={(weapon) => weapon.weaponSplId}>
				{(weapon) => (
					<ListLink
						to={weaponBuildPageUrl(weapon())}
						icon={<WeaponCircle weapon={weapon()} />}
					>
						{t(`weapons:MAIN_${weapon().weaponSplId}`)}
					</ListLink>
				)}
			</For>
		</div>
	);
}

function RoundWeaponImage(props: {
	weapon: BuildWeaponWithTop500Info;
	isSmall?: boolean;
}) {
	const { t } = useTranslation(["weapons"]);

	return (
		<a
			href={weaponBuildPageUrl(props.weapon)}
			title={t(`weapons:MAIN_${props.weapon.weaponSplId}`)}
			class={styles.weaponLink}
		>
			<WeaponCircle weapon={props.weapon} isSmall={props.isSmall ?? false} />
		</a>
	);
}

function WeaponCircle(props: {
	weapon: BuildWeaponWithTop500Info;
	isSmall?: boolean;
}) {
	return (
		<div class={[styles.weapon, { [styles.weaponSmall]: props.isSmall }]}>
			<Show when={props.weapon.isTop500}>
				<Image
					class={styles.top500}
					path={navIconUrl("xsearch")}
					alt=""
					size={props.isSmall ? 10 : 14}
					testId="top500-crown"
				/>
			</Show>
			<CircleBackdrop bordered class={styles.weaponBackdrop}>
				<WeaponImage
					weaponSplId={props.weapon.weaponSplId}
					variant="build"
					size={32}
				/>
			</CircleBackdrop>
		</div>
	);
}

function weaponBuildPageUrl(weapon: BuildWeaponWithTop500Info) {
	return weaponBuildPage(
		weaponSlug({ type: "MAIN", id: canonicalWeaponSplId(weapon.weaponSplId) }),
	);
}

function AbilitiesRowWithGear(props: {
	gearType: GearType;
	abilities: AbilityType[];
	gearId: number | null;
}) {
	const { t } = useTranslation(["gear"]);
	const translatedGearName = () =>
		t(`gear:${gearTypeToInitial(props.gearType)}_${props.gearId}` as any);

	return (
		<div class={styles.gearRow}>
			<Show when={typeof props.gearId === "number"}>
				<CircleBackdrop bordered class={styles.gearBackdrop}>
					<Image
						size={48}
						alt={translatedGearName()}
						title={translatedGearName()}
						path={gearImageUrl(props.gearType, props.gearId!)}
					/>
				</CircleBackdrop>
			</Show>
			<For each={props.abilities} keyed={false}>
				{(ability, i) => <AbilityIcon ability={ability()} isMain={i === 0} />}
			</For>
		</div>
	);
}

function AbilityIcon(props: { ability: AbilityType; isMain: boolean }) {
	const { t } = useTranslation(["game-misc"]);
	const name = () => t(`game-misc:ABILITY_${props.ability}`);

	return (
		<div
			class={[styles.ability, { [styles.abilityMain]: props.isMain }]}
			data-testid={`${props.ability}-ability`}
			title={name()}
		>
			<img
				alt={name()}
				src={`${abilityImageUrl(props.ability)}.avif`}
				class={styles.abilityImage}
				draggable="false"
				loading="lazy"
			/>
		</div>
	);
}

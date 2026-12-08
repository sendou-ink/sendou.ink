// twin-of: BuildGraphic.tsx@77a9701a9f80
import { createMemo, For, merge, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { Image, WeaponImage } from "~/components/Image";
import type { Tables } from "~/db/tables";
import type { AbilityPoints } from "~/features/build-analyzer/analyzer-types";
import { buildToAbilityPoints } from "~/features/build-analyzer/core/ability-points";
import { getAbilityChunksMapAsArray } from "~/features/build-analyzer/core/abilityChunksCalc";
import { apFromMap } from "~/features/build-analyzer/core/utils";
import type { BuildWeaponWithTop500Info } from "~/features/builds/builds-types";
import * as Patches from "~/features/builds/core/Patches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	Ability as AbilityType,
	AbilityWithUnknown,
	BuildAbilitiesTuple,
	GearType,
	ModeShort,
} from "~/modules/in-game-lists/types";
import {
	abilityImageUrl,
	gearImageUrl,
	modeImageUrl,
	navIconUrl,
} from "~/utils/urls";
import styles from "./BuildGraphic.module.css";
import { GraphicContainer } from "./Graphic";

const BUILD_GRAPHIC_WIDTH = 340;

const ABILITY_CHUNKS_MAX_PER_ROW = 7;

export interface BuildGraphicOwner {
	id: number;
	username: string;
	plusTier: number | null;
	customUrl?: Tables["User"]["customUrl"];
	avatar?: string | null;
}

export function BuildGraphic(props: {
	build: Pick<
		Tables["Build"],
		| "title"
		| "description"
		| "clothesGearSplId"
		| "headGearSplId"
		| "shoesGearSplId"
		| "updatedAt"
	> & {
		abilities: BuildAbilitiesTuple;
		modes: ModeShort[] | null;
		weapons: Array<BuildWeaponWithTop500Info>;
	};
	owner: BuildGraphicOwner;
	showTitle?: boolean;
	showAbilityPoints?: boolean;
	showAbilityChunks?: boolean;
}) {
	const merged = merge(
		{ showTitle: true, showAbilityPoints: true, showAbilityChunks: false },
		props,
	);
	const { t } = useTranslation(["weapons", "game-misc", "common"]);

	const abilityPoints = createMemo(() =>
		merged.showAbilityPoints
			? buildToAbilityPoints(props.build.abilities)
			: null,
	);
	const patch = () => Patches.ofTimestamp(props.build.updatedAt);
	const mainWeapon = () => props.build.weapons[0];
	const otherWeapons = () => props.build.weapons.slice(1);

	return (
		<GraphicContainer width={BUILD_GRAPHIC_WIDTH} class={styles.container}>
			<div class={styles.bar}>
				<For each={props.build.modes ?? []}>
					{(mode) => (
						<Image
							alt=""
							path={modeImageUrl(mode)}
							containerClassName={styles.mode}
							class={styles.modeImage}
						/>
					)}
				</For>
				<Show when={patch()}>
					{(patchName) => <div class={styles.patch}>{patchName()}</div>}
				</Show>
			</div>
			<div class={styles.header}>
				<WeaponCircle weapon={mainWeapon()} />
				<div class={styles.titleBlock}>
					<div class={styles.title}>
						{merged.showTitle
							? props.build.title
							: t(`weapons:MAIN_${mainWeapon().weaponSplId}`)}
					</div>
					<div class={styles.owner}>
						<Avatar
							user={{ id: props.owner.id, avatar: props.owner.avatar ?? null }}
							size="xxxsm"
							alt=""
						/>
						<span class={styles.username}>{props.owner.username}</span>
						<Show when={props.owner.plusTier}>
							<span class={styles.plusTier}>
								<Image
									path={navIconUrl("plus")}
									alt={t("common:pages.plus")}
									size={16}
								/>
								{props.owner.plusTier}
							</span>
						</Show>
					</div>
					<Show when={otherWeapons().length > 0}>
						<div class={styles.otherWeapons}>
							<For each={otherWeapons()}>
								{(weapon) => <WeaponCircle weapon={weapon} isSmall />}
							</For>
						</div>
					</Show>
				</div>
			</div>
			<div
				class={[
					styles.gearAbilities,
					{ [styles.withAbilityPoints]: Boolean(abilityPoints()) },
				]}
			>
				<GearRow
					gearType="HEAD"
					abilities={props.build.abilities[0]}
					gearId={props.build.headGearSplId}
					abilityPoints={abilityPoints()}
				/>
				<GearRow
					gearType="CLOTHES"
					abilities={props.build.abilities[1]}
					gearId={props.build.clothesGearSplId}
					abilityPoints={abilityPoints()}
				/>
				<GearRow
					gearType="SHOES"
					abilities={props.build.abilities[2]}
					gearId={props.build.shoesGearSplId}
					abilityPoints={abilityPoints()}
				/>
			</div>
			<Show when={merged.showAbilityChunks}>
				<AbilityChunksRow abilities={props.build.abilities} />
			</Show>
			<Show when={props.build.description}>
				{(description) => <div class={styles.description}>{description()}</div>}
			</Show>
		</GraphicContainer>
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
					size={props.isSmall ? 12 : 18}
				/>
			</Show>
			<CircleBackdrop bordered class={styles.weaponBackdrop}>
				<WeaponImage
					weaponSplId={props.weapon.weaponSplId}
					variant="build"
					size={64}
				/>
			</CircleBackdrop>
		</div>
	);
}

function GearRow(props: {
	gearType: GearType;
	abilities: AbilityType[];
	gearId: number | null;
	/** When null the ability point labels are hidden */
	abilityPoints: AbilityPoints | null;
}) {
	const { t } = useTranslation(["analyzer"]);

	return (
		<div class={styles.gearRow}>
			<Show when={typeof props.gearId === "number"}>
				<CircleBackdrop bordered class={styles.gearBackdrop}>
					<Image
						size={64}
						alt=""
						path={gearImageUrl(props.gearType, props.gearId!)}
					/>
				</CircleBackdrop>
			</Show>
			<AbilityIcon ability={props.abilities[0]} isMain />
			<For each={subAbilitySegments(props.abilities.slice(1))} keyed={false}>
				{(segment) => (
					<div class={styles.subAbilitySegment}>
						<For each={Array.from({ length: segment().count })} keyed={false}>
							{() => <AbilityIcon ability={segment().ability} />}
						</For>
						<Show when={props.abilityPoints}>
							{(abilityPoints) => (
								<div class={styles.abilityPointsLabel}>
									{apFromMap({
										abilityPoints: abilityPoints(),
										ability: segment().ability,
									})}
									{t("analyzer:abilityPoints.short")}
								</div>
							)}
						</Show>
					</div>
				)}
			</For>
		</div>
	);
}

function AbilityIcon(props: {
	ability: AbilityWithUnknown;
	isMain?: boolean;
	isSmall?: boolean;
}) {
	return (
		<div
			class={[
				styles.ability,
				{
					[styles.abilityMain]: props.isMain,
					[styles.abilitySmall]: props.isSmall,
				},
			]}
		>
			<Image
				alt=""
				path={abilityImageUrl(props.ability)}
				class={styles.abilityImage}
			/>
		</div>
	);
}

function AbilityChunksRow(props: { abilities: BuildAbilitiesTuple }) {
	const abilityChunks = createMemo(() =>
		getAbilityChunksMapAsArray(props.abilities),
	);
	const chunksPerRow = () => {
		const rowCount = Math.ceil(
			abilityChunks().length / ABILITY_CHUNKS_MAX_PER_ROW,
		);

		return Math.ceil(abilityChunks().length / rowCount);
	};

	return (
		<Show when={abilityChunks().length > 0}>
			<div class={styles.abilityChunks}>
				<div
					class={styles.abilityChunksList}
					style={{ "--chunks-per-row": String(chunksPerRow()) }}
				>
					<For each={abilityChunks()} keyed={([ability]) => ability}>
						{(chunk) => (
							<div class={styles.abilityChunk}>
								<AbilityIcon ability={chunk()[0]} isSmall />
								<div class={styles.abilityChunkCount}>{chunk()[1]}</div>
							</div>
						)}
					</For>
				</div>
			</div>
		</Show>
	);
}

function subAbilitySegments(subAbilities: AbilityType[]) {
	const segments: Array<{ ability: AbilityType; count: number }> = [];

	for (const ability of subAbilities) {
		const previousSegment = segments.at(-1);
		if (previousSegment?.ability === ability) {
			previousSegment.count++;
		} else {
			segments.push({ ability, count: 1 });
		}
	}

	return segments;
}

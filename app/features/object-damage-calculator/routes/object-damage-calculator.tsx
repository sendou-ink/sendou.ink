import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { type ComponentProps, createMemo, For, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { BackLink } from "~/components/BackLink";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSwitch } from "~/components/elements/Switch";
import {
	Image,
	SpecialWeaponImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { Label } from "~/components/Label";
import { Main } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import {
	WeaponLanding,
	type WeaponLandingState,
} from "~/components/WeaponLanding";
import { possibleApValues } from "~/features/build-analyzer/analyzer-constants";
import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import * as weaponLandingQueries from "~/features/build-analyzer/api/weapon-landing-queries";
import { CURRENT_PATCH } from "~/features/builds/builds-constants";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import {
	BIG_BUBBLER_ID,
	BOOYAH_BOMB_ID,
	CRAB_TANK_ID,
	INK_VAC_ID,
	SPLASH_WALL_ID,
	SPRINKLER_ID,
	SQUID_BEAKON_ID,
	SUPER_CHUMP_ID,
	TORPEDO_ID,
	TRIPLE_SPLASHDOWN_ID,
	WAVE_BREAKER_ID,
	weaponIdToCategory,
} from "~/modules/in-game-lists/weapon-ids";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	mainWeaponImageUrl,
	mainWeaponVariantImageUrl,
	modeImageUrl,
	navIconUrl,
	OBJECT_DAMAGE_CALCULATOR_URL,
	type SpecialWeaponImageVariant,
} from "~/utils/urls";
import {
	DAMAGING_SPECIAL_WEAPON_IDS,
	DAMAGING_SUB_WEAPON_IDS,
	translateDamageReceiver,
} from "../calculator-constants";
import { useObjectDamage } from "../calculator-hooks";
import { calculatorSearchParams } from "../calculator-search-params";
import type { DamageReceiver } from "../calculator-types";
import styles from "./object-damage-calculator.module.css";

export const route = defineFileRoute("/object-damage-calculator", {
	preload: () => {
		void weaponLandingQueries.weaponsWithKit();
		void weaponLandingQueries.ownPoolWeaponIds();
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "analyzer", "builds", "game-misc"],
	breadcrumb: () => ({
		imgPath: navIconUrl("object-damage-calculator"),
		href: OBJECT_DAMAGE_CALCULATOR_URL,
		type: "IMAGE",
	}),
};

export default function ObjectDamageCalculatorShell() {
	const [weapon] = useSearchParam(calculatorSearchParams, "weapon");
	// read here, not in the landing: it comes and goes with the weapon
	const weapons = createMemo(() => weaponLandingQueries.weaponsWithKit());
	const weaponPoolIds = createMemo(() =>
		weaponLandingQueries.ownPoolWeaponIds(),
	);

	useMetaTags(() => ({
		title: "Object Damage Calculator",
		ogTitle: "Splatoon 3 object damage calculator",
		description:
			"Calculate how much damage weapons do to objects in Splatoon 3. The list of objects includes Crab Tank, Big Bubbler, Splash Wall, Rainmaker shield and more.",
		image: ogPageImage("object-damage-calculator"),
	}));

	return (
		<Show
			when={weapon()}
			fallback={
				<ObjectDamageCalculatorWeaponLanding
					weapons={weapons()}
					weaponPoolIds={weaponPoolIds()}
				/>
			}
		>
			{(shownWeapon) => <ObjectDamagePage weapon={shownWeapon()} />}
		</Show>
	);
}

function ObjectDamageCalculatorWeaponLanding(
	props: Pick<
		ComponentProps<typeof WeaponLanding>,
		"weapons" | "weaponPoolIds"
	>,
) {
	const { t } = useTranslation(["common"]);
	const [params] = useSearchParamsTyped(calculatorSearchParams);

	const weaponHref = (weapon: AnyWeapon) =>
		calculatorSearchParams.href(OBJECT_DAMAGE_CALCULATOR_URL, {
			...params(),
			weapon,
			category: null,
		});

	return (
		<Main bigger>
			<WeaponLanding
				title={t("common:pages.object-damage-calculator")}
				backTo="/"
				weapons={props.weapons}
				weaponPoolIds={props.weaponPoolIds}
				weaponHref={(weaponId) => weaponHref({ type: "MAIN", id: weaponId })}
				subSpecial={{
					subWeaponIds: DAMAGING_SUB_WEAPON_IDS,
					specialWeaponIds: DAMAGING_SPECIAL_WEAPON_IDS,
					href: weaponHref,
				}}
				categoryHref={(category) =>
					calculatorSearchParams.href(OBJECT_DAMAGE_CALCULATOR_URL, {
						...params(),
						category,
					})
				}
				navItem="object-damage-calculator"
			/>
		</Main>
	);
}

function ObjectDamagePage(props: { weapon: AnyWeapon }) {
	const { t } = useTranslation(["analyzer"]);
	const {
		handleChange,
		damagesToReceivers,
		abilityPoints,
		damageType,
		allDamageTypes,
		multiShotCount,
		isMultiShot,
		combinedDamage,
	} = useObjectDamage(() => props.weapon);

	const showsDamageTypes = () =>
		Boolean(damagesToReceivers()) && allDamageTypes().length > 1;

	return (
		<Main class="stack lg">
			<WeaponHeader weapon={props.weapon} />
			{showsDamageTypes() || multiShotCount() ? (
				<div class={styles.controls}>
					{showsDamageTypes() ? (
						<div>
							<Label>{t("analyzer:labels.damageType")}</Label>
							<SendouChipRadioGroup wrap>
								<For each={allDamageTypes()}>
									{(optionDamageType) => (
										<SendouChipRadio
											name="damage"
											value={optionDamageType}
											checked={damageType() === optionDamageType}
											onChange={() =>
												handleChange({ newDamageType: optionDamageType })
											}
										>
											{t(`analyzer:damage.${optionDamageType}`)}
										</SendouChipRadio>
									)}
								</For>
							</SendouChipRadioGroup>
						</div>
					) : null}
					{multiShotCount() ? (
						<div class="stack sm horizontal items-center label-no-spacing">
							<label for="multi">×{multiShotCount()}</label>
							<SendouSwitch
								id="multi"
								isSelected={isMultiShot()}
								onChange={(isSelected) =>
									handleChange({ newIsMultiShot: isSelected })
								}
								data-testid="multi-switch"
							/>
						</div>
					) : null}
				</div>
			) : null}
			<Show
				when={damagesToReceivers()}
				fallback={<div>{t("analyzer:noDmgData")}</div>}
			>
				{(damages) => (
					<DamageReceiversGrid
						damagesToReceivers={damages()}
						abilityPoints={abilityPoints()}
						weapon={props.weapon}
					>
						<div>
							<select
								id="ap"
								value={abilityPoints()}
								onChange={(e) =>
									handleChange({
										newAbilityPoints: Number(e.currentTarget.value),
									})
								}
							>
								{possibleApValues().map((ap) => (
									<option value={ap} selected={String(ap) === abilityPoints()}>
										{ap}
										{t("analyzer:abilityPoints.short")}
									</option>
								))}
							</select>
						</div>
					</DamageReceiversGrid>
				)}
			</Show>
			<div class={styles.bottomContainer}>
				<div class="text-lighter text-xs">
					<div>{t("analyzer:dmgHtdExplanation")}</div>
					{combinedDamage() ? (
						<div>
							{combinedDamage()?.onlyFullyChargedExplodes
								? t("analyzer:combinedExplanation.fullyChargedArrow")
								: t("analyzer:combinedExplanation.direct")}
						</div>
					) : null}
				</div>
				<div class={styles.patch}>
					{t("analyzer:patch")} {CURRENT_PATCH}
				</div>
			</div>
		</Main>
	);
}

function WeaponHeader(props: { weapon: AnyWeapon }) {
	const { t } = useTranslation(["weapons", "common"]);
	const [params] = useSearchParamsTyped(calculatorSearchParams);

	return (
		<PageHeader
			image={
				<CircleBackdrop
					class={
						props.weapon.type !== "MAIN"
							? styles.subSpecialImageBackdrop
							: undefined
					}
				>
					<AnyWeaponImage weapon={props.weapon} size={36} />
				</CircleBackdrop>
			}
			title={t(`weapons:${props.weapon.type}_${props.weapon.id}` as any)}
			subtitle={
				<>
					<Image
						path={navIconUrl("object-damage-calculator")}
						size={16}
						alt=""
					/>
					{t("common:pages.object-damage-calculator")}
				</>
			}
			back={
				<BackLink
					to={calculatorSearchParams.href(OBJECT_DAMAGE_CALCULATOR_URL, {
						...params(),
						weapon: null,
						category: weaponLandingCategory(props.weapon),
					})}
					state={JSON.stringify({
						focusSearch: true,
					} satisfies WeaponLandingState)}
				/>
			}
		/>
	);
}

function AnyWeaponImage(props: { weapon: AnyWeapon; size: number }) {
	return <>{anyWeaponImage(props.weapon, props.size)}</>;
}

function anyWeaponImage(weapon: AnyWeapon, size: number) {
	switch (weapon.type) {
		case "MAIN":
			return (
				<WeaponImage weaponSplId={weapon.id} variant="build" size={size} />
			);
		case "SUB":
			return <SubWeaponImage subWeaponId={weapon.id} size={size} />;
		case "SPECIAL":
			return <SpecialWeaponImage specialWeaponId={weapon.id} size={size} />;
	}
}

function weaponLandingCategory(weapon: AnyWeapon) {
	if (weapon.type === "SUB") return "SUBS";
	if (weapon.type === "SPECIAL") return "SPECIALS";

	return weaponIdToCategory(weapon.id);
}

const RECEIVER_IMAGE_SIZE = 24;

type DamageReceiverIcon =
	| { kind: "sub"; id: SubWeaponId }
	| {
			kind: "special";
			id: SpecialWeaponId;
			variant?: SpecialWeaponImageVariant;
	  }
	| { kind: "path"; path: string };

const damageReceiverImages: Record<DamageReceiver, DamageReceiverIcon> = {
	Bomb_TorpedoBullet: { kind: "sub", id: TORPEDO_ID },
	BlowerInhale: { kind: "special", id: INK_VAC_ID },
	Chariot: { kind: "special", id: CRAB_TANK_ID },
	Gachihoko_Barrier: { kind: "path", path: modeImageUrl("RM") },
	GreatBarrier_Barrier: { kind: "special", id: BIG_BUBBLER_ID },
	GreatBarrier_WeakPoint: {
		kind: "special",
		id: BIG_BUBBLER_ID,
		variant: "weakpoints",
	},
	NiceBall_Armor: { kind: "special", id: BOOYAH_BOMB_ID },
	ShockSonar: { kind: "special", id: WAVE_BREAKER_ID },
	Wsb_Flag: { kind: "sub", id: SQUID_BEAKON_ID },
	Wsb_Shield: { kind: "sub", id: SPLASH_WALL_ID },
	Wsb_Sprinkler: { kind: "sub", id: SPRINKLER_ID },
	BulletUmbrellaCanopyNormal: { kind: "path", path: mainWeaponImageUrl(6000) },
	BulletUmbrellaCanopyWide: { kind: "path", path: mainWeaponImageUrl(6010) },
	BulletUmbrellaCanopyCompact: {
		kind: "path",
		path: mainWeaponImageUrl(6020),
	},
	BulletShelterCanopyFocus: { kind: "path", path: mainWeaponImageUrl(6030) },
	BulletUmbrellaCanopyNormal_Launched: {
		kind: "path",
		path: mainWeaponVariantImageUrl(6000, "launched"),
	},
	BulletUmbrellaCanopyWide_Launched: {
		kind: "path",
		path: mainWeaponVariantImageUrl(6010, "launched"),
	},
	BulletShelterCanopyFocus_Launched: {
		kind: "path",
		path: mainWeaponVariantImageUrl(6030, "launched"),
	},
	Decoy: { kind: "special", id: SUPER_CHUMP_ID },
	BulletPogo: { kind: "special", id: TRIPLE_SPLASHDOWN_ID },
};

function DamageReceiverImage(props: { icon: DamageReceiverIcon; alt: string }) {
	return <>{damageReceiverImage(props.icon, props.alt)}</>;
}

function damageReceiverImage(icon: DamageReceiverIcon, alt: string) {
	switch (icon.kind) {
		case "sub":
			return (
				<SubWeaponImage
					subWeaponId={icon.id}
					alt={alt}
					size={RECEIVER_IMAGE_SIZE}
					containerClassName={styles.receiverImage}
				/>
			);
		case "special":
			return (
				<SpecialWeaponImage
					specialWeaponId={icon.id}
					variant={icon.variant}
					alt={alt}
					size={RECEIVER_IMAGE_SIZE}
					containerClassName={styles.receiverImage}
				/>
			);
		case "path":
			return (
				<Image
					containerClassName={styles.receiverImage}
					alt={alt}
					path={icon.path}
					size={RECEIVER_IMAGE_SIZE}
				/>
			);
	}
}

function damageReceiverAp(receiver: DamageReceiver) {
	switch (receiver) {
		case "GreatBarrier_Barrier":
		case "GreatBarrier_WeakPoint":
			return <Ability ability="SPU" size="TINY" class={styles.ability} />;
		case "Wsb_Shield":
			return (
				<Ability ability="BRU" size="TINY" class="object-damage__ability" />
			);
		default:
			return null;
	}
}

type ObjectDamage = ReturnType<typeof useObjectDamage>;

function DamageReceiversGrid(props: {
	weapon: AnyWeapon;
	damagesToReceivers: NonNullable<
		ReturnType<ObjectDamage["damagesToReceivers"]>
	>;
	children: JSX.Element;
	abilityPoints: string;
}): JSX.Element {
	const { t } = useTranslation(["weapons", "analyzer", "common", "game-misc"]);

	const translateReceiver = (receiver: DamageReceiver) =>
		translateDamageReceiver(t, receiver);
	return (
		<div>
			<div
				class={styles.grid}
				style={{
					"grid-template-columns": gridTemplateColumnsValue(
						props.damagesToReceivers[0]?.damages.length ?? 0,
					),
				}}
			>
				<div
					class={styles.tableHeader}
					style={{ "z-index": "1", "justify-content": "center" }}
				>
					<div>
						<Label for="ap">
							{t("analyzer:labels.amountOf")}
							<div class={styles.apLabel}>
								<Ability ability="BRU" size="TINY" />
								<Ability ability="SPU" size="TINY" />
							</div>
						</Label>
					</div>
					<div>{props.children}</div>
				</div>
				<For
					each={props.damagesToReceivers[0]?.damages ?? []}
					keyed={(damage) => damage.id}
				>
					{(damage) => (
						<div class={styles.tableHeader}>
							{t(`weapons:${props.weapon.type}_${props.weapon.id}` as any)}
							<div class="text-lighter stack horizontal sm justify-center items-center">
								<HeaderWeaponImage weapon={props.weapon} />
							</div>
							<div class={[styles.distance, !damage().distance && "invisible"]}>
								{t("analyzer:distanceInline", {
									value: distanceValue(damage().distance),
								})}
							</div>
							<div class="stack horizontal sm justify-center items-center">
								{t(`analyzer:damage.${damage().type}`)}
								{damage().objectShredder ? (
									<Ability
										ability="OS"
										size="TINY"
										class={styles.objectShredder}
									/>
								) : null}
							</div>
						</div>
					)}
				</For>
				<For
					each={props.damagesToReceivers}
					keyed={(damageToReceiver) => damageToReceiver.receiver}
				>
					{(damageToReceiver) => (
						<>
							<div class={styles.tableHeader}>
								<div>
									<Label for="ap">
										<div class={styles.apLabel}>
											{props.abilityPoints !== "0"
												? damageReceiverAp(damageToReceiver().receiver)
												: null}
										</div>
									</Label>
									<SendouPopover
										trigger={
											<button type="button" class={styles.receiverButton}>
												<DamageReceiverImage
													icon={
														damageReceiverImages[damageToReceiver().receiver]
													}
													alt={translateReceiver(damageToReceiver().receiver)}
												/>
											</button>
										}
									>
										{translateReceiver(damageToReceiver().receiver)}
									</SendouPopover>
								</div>
								<div class={styles.hp}>
									<span data-testid={`hp-${damageToReceiver().receiver}`}>
										{R.round(damageToReceiver().hitPoints, 2)}
									</span>
									{t("analyzer:suffix.hp")}
								</div>
							</div>
							<For
								each={damageToReceiver().damages}
								keyed={(damage) => damage.id}
							>
								{(damage) => (
									<div class={styles.tableCard}>
										<div class={styles.tableCardResults}>
											<abbr
												class={styles.abbr}
												title={t("analyzer:stat.category.damage")}
											>
												{t("analyzer:damageShort")}
											</abbr>
											<div
												data-testid={`dmg${
													damage().objectShredder ? "-os" : ""
												}-${damageToReceiver().receiver}`}
											>
												{damage().value}
											</div>
											<abbr
												class={styles.abbr}
												title={t("analyzer:hitsToDestroyLong")}
											>
												{t("analyzer:hitsToDestroyShort")}
											</abbr>
											<div
												data-testid={`htd${
													damage().objectShredder ? "-os" : ""
												}-${damageToReceiver().receiver}`}
											>
												{Number.isFinite(damage().hitsToDestroy)
													? damage().hitsToDestroy
													: "∞"}
											</div>
										</div>
										<div class={styles.multiplier}>
											{damage()
												.multipliers.map((multiplier) => `×${multiplier}`)
												.join(" + ")}
										</div>
									</div>
								)}
							</For>
						</>
					)}
				</For>
			</div>
		</div>
	);
}

function HeaderWeaponImage(props: { weapon: AnyWeapon }) {
	return <>{headerWeaponImage(props.weapon)}</>;
}

function headerWeaponImage(weapon: AnyWeapon) {
	switch (weapon.type) {
		case "MAIN":
			return (
				<WeaponImage
					weaponSplId={weapon.id}
					width={24}
					height={24}
					variant="build"
					class={styles.weaponImage}
				/>
			);
		case "SUB":
			return (
				<SubWeaponImage
					subWeaponId={weapon.id}
					size={24}
					class={styles.weaponImage}
				/>
			);
		case "SPECIAL":
			return (
				<SpecialWeaponImage
					specialWeaponId={weapon.id}
					size={24}
					class={styles.weaponImage}
				/>
			);
	}
}

function distanceValue(distance: number | number[] | undefined) {
	return Array.isArray(distance) ? distance.join("-") : distance;
}

function gridTemplateColumnsValue(dataColumnsCount: number) {
	return `max-content ${new Array(dataColumnsCount)
		.fill(null)
		.map(() => "1fr")
		.join(" ")}`;
}

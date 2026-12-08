// twin-of: AbilityPalette.tsx@0ae6f5faeeb9
import type { JSX } from "@solidjs/web";
import { omit } from "solid-js";
import {
	HatGlasses,
	Layers,
	type LucideIcon,
	Shirt,
	SportShoe,
} from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { abilities } from "~/modules/in-game-lists/abilities";
import type {
	Ability as AbilityName,
	AbilityType,
} from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import styles from "./AbilityPalette.module.css";
import { Image } from "./Image";

const PALETTE_GROUPS: PaletteGroup[] = [
	{ type: "STACKABLE", label: "Stackable abilities", Icon: Layers },
	{
		type: "HEAD_MAIN_ONLY",
		label: "Headgear-only abilities",
		Icon: HatGlasses,
	},
	{ type: "CLOTHES_MAIN_ONLY", label: "Clothing-only abilities", Icon: Shirt },
	{ type: "SHOES_MAIN_ONLY", label: "Shoes-only abilities", Icon: SportShoe },
];

interface PaletteGroup {
	type: AbilityType;
	label: string;
	Icon: LucideIcon;
}

/** Every ability grouped into rows by type (stackable, then the main-only abilities per gear piece). */
export function AbilityPalette(props: {
	/** Renders one ability's button, typically an `<AbilityPaletteButton />`. */
	renderAbility: (ability: AbilityName) => JSX.Element;
}) {
	return (
		<div class={styles.palette}>
			{PALETTE_GROUPS.map((group) => (
				<fieldset aria-label={group.label} class={styles.paletteGroup}>
					<span aria-hidden="true" class={styles.rowMarker}>
						<group.Icon size={22} strokeWidth={2.5} />
					</span>
					{abilities
						.filter((ability) => ability.type === group.type)
						.map((ability) => props.renderAbility(ability.name))}
				</fieldset>
			))}
		</div>
	);
}

/**
 * Ability icon button for an `<AbilityPalette />`. `aria-disabled` greys it out (it stays focusable),
 * `aria-pressed` marks it selected.
 */
export function AbilityPaletteButton(
	props: Omit<
		JSX.ButtonHTMLAttributes<HTMLButtonElement>,
		"children" | "class" | "onClick"
	> & {
		ability: AbilityName;
		class?: string;
		onClick?: (event: MouseEvent) => void;
	},
) {
	const { t } = useTranslation(["game-misc"]);
	const rest = omit(props, "ability", "class", "onClick");
	const name = () => t(`game-misc:ABILITY_${props.ability}`);
	const isDisabled = () => String(props["aria-disabled"]) === "true";

	return (
		<button
			type="button"
			class={[styles.abilityButton, props.class]}
			aria-label={name()}
			title={name()}
			onClick={(event) => {
				if (isDisabled()) return;
				props.onClick?.(event);
			}}
			data-testid={`${props.ability}-ability-button`}
			{...rest}
		>
			<Image
				alt=""
				path={abilityImageUrl(props.ability)}
				width={32}
				height={32}
			/>
		</button>
	);
}

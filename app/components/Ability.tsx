import { dynamic } from "@solidjs/web";
import { isStatic } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { AbilityWithUnknown } from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import styles from "./Ability.module.css";
import { Image } from "./Image";

const sizeMap = {
	HUGE: 64,
	MAIN: 42,
	SUB: 32,
	SUBTINY: 26,
	TINY: 22,
} as const;

export function Ability(props: {
	ability: AbilityWithUnknown;
	size: keyof typeof sizeMap;
	onClick?: () => void;
	class?: string;
}) {
	const { t } = useTranslation(["game-misc", "builds"]);
	const sizeNumber = () => sizeMap[props.size];

	// Force "UNKNOWN" ability icons to be readonly
	const readonly = () =>
		typeof props.onClick === "undefined" || props.ability === "UNKNOWN";

	const altText = () =>
		props.ability !== "UNKNOWN"
			? t(`game-misc:ABILITY_${props.ability}`)
			: t("builds:emptyAbilitySlot");

	const Root = dynamic(() => (readonly() ? "div" : "button"), {
		static: isStatic(props, "onClick") && !props.onClick,
	});

	return (
		<Root
			class={[styles.ability, { [styles.readonly]: readonly() }, props.class]}
			style={{
				"--ability-size": `${sizeNumber()}px`,
			}}
			onClick={() => props.onClick?.()}
			data-testid={`${props.ability}-ability`}
			type={readonly() ? undefined : "button"}
		>
			<Image
				alt={altText()}
				title={altText()}
				path={abilityImageUrl(props.ability)}
				size={sizeNumber()}
			/>
		</Root>
	);
}

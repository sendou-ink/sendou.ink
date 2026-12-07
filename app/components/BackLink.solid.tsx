import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { omit } from "solid-js";
import { ArrowLeft } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BackLink.module.css";

/** Pill shaped link with a leading arrow, for navigating back up to a parent view. Says "Back" unless given children. */
export function BackLink(
	props: {
		to: string;
		class?: string;
		children?: JSX.Element;
	} & Omit<
		JSX.AnchorHTMLAttributes<HTMLAnchorElement>,
		"href" | "class" | "children"
	>,
) {
	const { t } = useTranslation(["common"]);
	const rest = omit(props, "to", "class", "children");

	return (
		<a {...rest} href={props.to} class={clsx(styles.backLink, props.class)}>
			<ArrowLeft class={styles.icon} />
			{props.children ?? t("common:actions.back")}
		</a>
	);
}

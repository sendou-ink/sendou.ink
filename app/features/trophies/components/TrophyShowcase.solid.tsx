// twin-of: TrophyShowcase.tsx@da82f0e8ef7c
import type { JSX } from "@solidjs/web";
import { SendouDialog } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { trophyPage } from "~/utils/urls";
import { Trophy } from "./Trophy";
import styles from "./TrophyShowcase.module.css";

export function TrophyShowcase(props: {
	model: string;
	code?: string | null;
	children: JSX.Element;
	class?: string;
	detailsClassName?: string;
}) {
	return (
		<div class={styles.wrapper}>
			<div class={[styles.content, props.class]}>
				<Trophy model={props.model} code={props.code} showUnsupportedText />
				<div class={[styles.details, props.detailsClassName]}>
					{props.children}
				</div>
			</div>
		</div>
	);
}

export function TrophyShowcaseModal(props: {
	trophy: { id: number; name: string; model: string; code?: string | null };
	onClose: () => void;
	children?: JSX.Element;
}) {
	const { t } = useTranslation(["trophies"]);

	return (
		<SendouDialog
			isOpen
			onClose={props.onClose}
			showHeading={false}
			isDismissable
			class={styles.modal}
		>
			<TrophyShowcase model={props.trophy.model} code={props.trophy.code}>
				<div class="stack xxs">
					<p class={styles.trophyName}>{props.trophy.name}</p>
					<a href={trophyPage(props.trophy.id)} class={styles.trophyPageLink}>
						{t("trophies:display.viewTrophyPage")}
					</a>
				</div>
				{props.children}
			</TrophyShowcase>
		</SendouDialog>
	);
}

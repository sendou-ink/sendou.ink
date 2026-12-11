// twin-of: TierListGraphic.tsx@0d74e4b526f4
import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { GraphicContainer } from "~/features/img-export/components/Graphic";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as DragIds from "../core/DragIds";
import * as TierLabel from "../core/TierLabel";
import type {
	TierListItem,
	TierListMakerTier,
} from "../tier-list-maker-schemas";
import styles from "./TierListGraphic.module.css";
import { TierListItemImage } from "./TierListItemImage";

export interface TierListGraphicAuthor {
	id: number;
	username: string;
	avatar: string | null;
}

export function TierListGraphic(props: {
	title: string;
	author?: TierListGraphicAuthor;
	tiers: Array<TierListMakerTier & { items: TierListItem[] }>;
	showTierHeaders: boolean;
}) {
	const { t } = useTranslation(["tier-list-maker"]);

	return (
		<GraphicContainer>
			{props.title ? <div class={styles.title}>{props.title}</div> : null}
			{props.author ? (
				<div class={styles.author}>
					<span class={styles.authorBy}>{t("tier-list-maker:by")}</span>
					<Avatar user={props.author} size="xxxs" alt="" />
					<span class={styles.authorName}>{props.author.username}</span>
				</div>
			) : null}
			<div
				class={[
					styles.tiers,
					{ [styles.tiersWithoutLabels]: !props.showTierHeaders },
				]}
			>
				<For each={props.tiers} keyed={(tier) => tier.id}>
					{(tier) => (
						<div class={styles.tierRow}>
							{props.showTierHeaders ? (
								<div
									class={styles.tierLabel}
									style={{
										"background-color": tier().color,
										color: TierLabel.textColor(tier().color),
									}}
								>
									<span
										style={{ "font-size": TierLabel.fontSize(tier().name) }}
									>
										{tier().name}
									</span>
								</div>
							) : null}
							<div class={styles.tierItems}>
								<For each={tier().items} keyed={(item) => DragIds.itemId(item)}>
									{(item) => <TierListItemImage item={item()} />}
								</For>
							</div>
						</div>
					)}
				</For>
			</div>
		</GraphicContainer>
	);
}

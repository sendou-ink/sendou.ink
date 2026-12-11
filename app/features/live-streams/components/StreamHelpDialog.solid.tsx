// twin-of: StreamHelpDialog.tsx@8eb88033f0fe
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { CircleHelp } from "~/components/icons/lucide";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as StreamRanking from "~/features/sidebar/core/StreamRanking";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./StreamHelpDialog.module.css";
import { StreamPlatformIcon } from "./StreamPlatformIcon";

/** Help button opening a dialog explaining how to get your own stream shown on sendou.ink. */
export function StreamHelpDialog(props: { class?: string }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouDialog
			heading={t("common:streams.help.heading")}
			isDismissable
			showCloseButton
			trigger={
				<SendouButton
					variant="minimal"
					size="small"
					icon={<CircleHelp />}
					class={
						props.class ? `${styles.trigger} ${props.class}` : styles.trigger
					}
				>
					{t("common:streams.help.trigger")}
				</SendouButton>
			}
		>
			<div class={styles.content}>
				<section class={styles.section}>
					<h3 class={styles.title}>{t("common:streams.help.connect.title")}</h3>
					<p>{t("common:streams.help.connect")}</p>
					<p>{t("common:streams.help.refresh")}</p>
				</section>
				<section class={styles.section}>
					<h3 class={styles.title}>
						<StreamPlatformIcon platform="TWITCH" class={styles.icon} />
						Twitch
					</h3>
					<p>{t("common:streams.help.twitch")}</p>
				</section>
				<section class={styles.section}>
					<h3 class={styles.title}>
						<StreamPlatformIcon platform="YOUTUBE" class={styles.icon} />
						YouTube
					</h3>
					<p>{t("common:streams.help.youtube")}</p>
				</section>
				<section class={styles.section}>
					<h3 class={styles.title}>{t("common:streams.help.sidebar.title")}</h3>
					<p>
						{t("common:streams.help.sidebar", {
							minXp: StreamRanking.minXpForStreamToBeShown(),
							minSets: MATCHES_COUNT_NEEDED_FOR_LEADERBOARD,
						})}
					</p>
				</section>
			</div>
		</SendouDialog>
	);
}

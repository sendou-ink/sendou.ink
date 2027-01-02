import { SendouButton } from "~/components/elements/Button";
import { RefreshCcw } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { DISCORD_REFRESH_URL, EDIT_PROFILE_PAGE } from "~/utils/urls";
import styles from "./DiscordSyncCard.module.css";

export function DiscordSyncCard() {
	const { t } = useTranslation(["user"]);

	return (
		<section class={styles.card}>
			<div class={styles.header}>
				<h2 class={styles.title}>{t("user:discordSync.title")}</h2>
				<form method="post" action={DISCORD_REFRESH_URL}>
					<input type="hidden" name="returnTo" value={EDIT_PROFILE_PAGE} />
					<SendouButton size="miniscule" icon={<RefreshCcw />} type="submit">
						{t("user:discordSync.refresh")}
					</SendouButton>
				</form>
			</div>
			<p class={styles.description}>{t("user:discordSync.description")}</p>
		</section>
	);
}

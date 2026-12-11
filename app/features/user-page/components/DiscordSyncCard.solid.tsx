// twin-of: DiscordSyncCard.tsx@a9a17c70cf60
import { useLocation } from "@solidjs/router";
import { SendouButton } from "~/components/elements/Button";
import { RefreshCcw } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { DISCORD_REFRESH_URL } from "~/utils/urls";
import styles from "./DiscordSyncCard.module.css";

export function DiscordSyncCard() {
	const { t } = useTranslation(["user"]);
	const location = useLocation();

	return (
		<section class={styles.card}>
			<div class={styles.header}>
				<h2 class={styles.title}>{t("user:discordSync.title")}</h2>
				<form method="post" action={DISCORD_REFRESH_URL}>
					<input type="hidden" name="returnTo" value={location.pathname} />
					<SendouButton size="miniscule" icon={<RefreshCcw />} type="submit">
						{t("user:discordSync.refresh")}
					</SendouButton>
				</form>
			</div>
			<p class={styles.description}>{t("user:discordSync.description")}</p>
		</section>
	);
}

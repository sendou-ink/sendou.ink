import { For } from "solid-js";
import { ChevronRight, LogOut } from "~/components/icons/lucide";
import { LogOutForm } from "~/features/auth/components/LogOutForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SETTINGS_PAGE } from "~/utils/urls";
import { settingsSearchParams } from "../settings-search-params";
import { SETTINGS_TABS, type SettingsTabGroup } from "../settings-tabs";
import styles from "./SettingsMenu.module.css";

/** The settings tabs as a list of links, for screens too narrow to show them next to the open one. */
export function SettingsMenu(props: {
	groups: SettingsTabGroup[];
	withLogOut: boolean;
}) {
	const { t } = useTranslation(["settings", "common"]);

	return (
		<nav class={styles.menu}>
			<For each={props.groups}>
				{(group) => (
					<section>
						<h3 class={styles.heading}>{t(group.label)}</h3>
						<ul class={styles.list}>
							<For each={group.tabs}>
								{(slug) => {
									const { icon: Icon, label } = SETTINGS_TABS[slug];

									return (
										<li>
											<a
												href={settingsSearchParams.href(SETTINGS_PAGE, {
													tab: slug,
												})}
												class={styles.row}
											>
												<Icon class={styles.icon} />
												{t(label)}
												<ChevronRight class={styles.chevron} />
											</a>
										</li>
									);
								}}
							</For>
						</ul>
					</section>
				)}
			</For>
			{props.withLogOut ? (
				<LogOutForm class={styles.list}>
					<button type="submit" class={[styles.row, styles.logOut]}>
						<LogOut class={styles.icon} />
						{t("common:header.logout")}
					</button>
				</LogOutForm>
			) : null}
		</nav>
	);
}

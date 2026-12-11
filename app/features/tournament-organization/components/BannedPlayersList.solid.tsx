// twin-of: BannedPlayersList.tsx@7c6187746372
import { isPast } from "date-fns";
import { createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { LocaleTime } from "~/components/LocaleTime";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import { BanUserModal } from "~/features/tournament-organization/components/BanUserModal";
import type { OrganizationPageLoaderData } from "~/features/tournament-organization/loaders/org.$slug.server";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import styles from "../components/BannedPlayersList.module.css";

const MAX_NOTE_LENGTH = 30;

export function BannedUsersList(props: {
	bannedUsers: NonNullable<OrganizationPageLoaderData["bannedUsers"]>;
}) {
	const { t } = useTranslation(["org"]);

	const bannedUsersKey = () =>
		(props.bannedUsers ?? [])
			.map((u) => [u.id, u.privateNote].join("-"))
			.join(",");

	// a new key remounts the modal, resetting its form after a ban
	const banPlayerButton = () => (
		<div class={styles.banPlayerButton}>
			<For each={[bannedUsersKey()]}>{() => <BanUserModal />}</For>
		</div>
	);

	return (
		<Show
			when={props.bannedUsers.length > 0}
			fallback={
				<div class="stack lg">
					<div class="text-sm">{t("org:banned.empty")}</div>
					{banPlayerButton()}
				</div>
			}
		>
			<div class="stack lg">
				<div class="text-sm">{t("org:banned.description")}</div>
				<div class={styles.bannedUsersContainer}>
					<Table>
						<thead>
							<tr>
								<th>{t("org:banned.player")}</th>
								<th>{t("org:banned.note")}</th>
								<th>{t("org:banned.date")}</th>
								<th>{t("org:banned.expires")}</th>
								<th>{t("org:banned.actions")}</th>
							</tr>
						</thead>
						<tbody>
							<For each={props.bannedUsers} keyed={(user) => user.id}>
								{(bannedUser) => {
									const isExpired = () =>
										Boolean(bannedUser().expiresAt) &&
										isPast(databaseTimestampToDate(bannedUser().expiresAt!));

									return (
										<tr>
											<td>
												<UserLink user={bannedUser()} size="xs">
													<span class={{ [styles.expiredBan]: isExpired() }}>
														{bannedUser().username}
													</span>
												</UserLink>
											</td>
											<td class={["text-sm text-lighter", styles.reasonCell]}>
												<BanNote note={bannedUser().privateNote} />
											</td>
											<td class="text-sm text-lighter whitespace-nowrap">
												<LocaleTime
													date={bannedUser().updatedAt}
													options={{
														day: "numeric",
														month: "numeric",
														year: "numeric",
													}}
												/>
											</td>
											<td class="text-sm text-lighter whitespace-nowrap">
												{bannedUser().expiresAt ? (
													<LocaleTime
														date={bannedUser().expiresAt!}
														options={{
															day: "numeric",
															month: "numeric",
															year: "numeric",
														}}
													/>
												) : (
													t("org:banned.permanent")
												)}
											</td>
											<td class={styles.actionsCell}>
												<FormWithConfirm
													fields={[
														["_action", "UNBAN_USER"],
														["userId", bannedUser().id],
													]}
													dialogHeading={t("org:banned.unbanConfirm", {
														username: bannedUser().username,
													})}
													submitButtonText={t("org:banned.unban")}
												>
													<SendouButton
														variant="minimal-destructive"
														size="small"
													>
														{t("org:banned.unban")}
													</SendouButton>
												</FormWithConfirm>
											</td>
										</tr>
									);
								}}
							</For>
						</tbody>
					</Table>
				</div>
				{banPlayerButton()}
			</div>
		</Show>
	);
}

function BanNote(props: { note: string | null }) {
	const { t } = useTranslation(["common"]);
	const [isExpanded, setIsExpanded] = createSignal(false);

	const shouldTruncate = () => (props.note ?? "").length > MAX_NOTE_LENGTH;
	const displayText = () =>
		shouldTruncate() && !isExpanded()
			? `${props.note!.slice(0, MAX_NOTE_LENGTH)}...`
			: props.note;

	return (
		<Show when={props.note} fallback="-">
			<div class={styles.noteContainer}>
				<span>{displayText()}</span>
				{shouldTruncate() ? (
					<button
						type="button"
						class={styles.expandButton}
						onClick={() => setIsExpanded(!isExpanded())}
					>
						{isExpanded()
							? t("common:actions.showLess")
							: t("common:actions.showMore")}
					</button>
				) : null}
			</div>
		</Show>
	);
}

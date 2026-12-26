import { createSignal, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { LocaleTime } from "~/components/LocaleTime";
import { Table } from "~/components/Table";
import { UserLink } from "~/components/UserLink";
import { BanUserModal } from "~/features/tournament-organization/components/BanUserModal";
import * as OrganizationBan from "~/features/tournament-organization/core/OrganizationBan";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/organization-mutations";
import type { OrganizationBannedUsers } from "../api/organization-queries";
import styles from "../components/BannedPlayersList.module.css";

const MAX_NOTE_LENGTH = 30;

export function BannedUsersList(props: {
	organizationSlug: string;
	bannedUsers: OrganizationBannedUsers;
}) {
	const { t } = useTranslation(["org"]);
	const unban = useMutation(mutations.unbanUser);

	const bannedUsersKey = () =>
		props.bannedUsers.map((u) => [u.id, u.updatedAt].join("-")).join(",");

	// a new key remounts the modal, closing it and resetting its form after a ban or a changed one
	const banPlayerButton = () => (
		<div class={styles.banPlayerButton}>
			<For each={[bannedUsersKey()]}>
				{() => <BanUserModal organizationSlug={props.organizationSlug} />}
			</For>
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
										!OrganizationBan.isActive(bannedUser());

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
													onConfirm={() =>
														void unban({
															organizationSlug: props.organizationSlug,
															userId: bannedUser().id,
														})
													}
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

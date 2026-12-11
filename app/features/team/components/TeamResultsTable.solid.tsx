// twin-of: TeamResultsTable.tsx@f84c5013d216
import { For } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { Users } from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { Placement } from "~/components/Placement";
import { Table } from "~/components/Table";
import { TierPill } from "~/components/TierPill";
import { UserLink } from "~/components/UserLink";
import type { TeamResultsLoaderData } from "~/features/team/loaders/t.$customUrl.results.server";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { smallImageUrl, tournamentTeamPage } from "~/utils/urls";

import styles from "./TeamResultsTable.module.css";

interface TeamResultsTableProps {
	results: TeamResultsLoaderData["results"];
}

export function TeamResultsTable(props: TeamResultsTableProps) {
	const { t } = useTranslation("user");

	return (
		<Table>
			<thead>
				<tr>
					<th>{t("results.placing")}</th>
					<th>{t("results.date")}</th>
					<th>{t("results.tournament")}</th>
					<th>{t("results.subs")}</th>
				</tr>
			</thead>
			<tbody>
				<For each={props.results} keyed={(result) => result.tournamentId}>
					{(result) => (
						<tr>
							<td class="pl-4 whitespace-nowrap">
								<div class="stack horizontal xs items-end">
									<Placement placement={result().placement} />{" "}
									<div class="text-lighter">/ {result().participantCount}</div>
								</div>
							</td>
							<td class="whitespace-nowrap">
								<LocaleTime
									date={result().startsAt}
									options={{
										day: "numeric",
										month: "numeric",
										year: "numeric",
									}}
								/>
							</td>
							<td>
								<div class="stack horizontal xs items-center">
									{result().logoUrl ? (
										<img
											src={smallImageUrl(result().logoUrl!)}
											alt=""
											width={18}
											height={18}
											class="rounded-full"
										/>
									) : null}
									<a
										href={tournamentTeamPage({
											tournamentTeamId: result().tournamentTeamId,
											tournamentId: result().tournamentId,
										})}
									>
										{result().tournamentName}
									</a>
									{result().div ? (
										<span class="text-lighter">({result().div})</span>
									) : null}
									{result().tier ? <TierPill tier={result().tier!} /> : null}
								</div>
							</td>
							<td>
								{result().subs.length > 0 ? (
									<div class="stack horizontal md items-center">
										<SendouPopover
											trigger={
												<SendouButton
													icon={<Users />}
													size="small"
													variant="minimal"
												>
													{result().subs.length}
												</SendouButton>
											}
										>
											<ul class={styles.players}>
												<For each={result().subs} keyed={(player) => player.id}>
													{(player) => (
														<li class="flex items-center">
															<UserLink user={player()} />
														</li>
													)}
												</For>
											</ul>
										</SendouPopover>
									</div>
								) : null}
							</td>
						</tr>
					)}
				</For>
			</tbody>
		</Table>
	);
}

import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { useMetaTags } from "~/hooks/useMetaTags";
import * as queries from "../api/suspended-queries";
import * as BanStatus from "../core/BanStatus";

export const route = defineFileRoute("/suspended", {
	preload: () => void queries.ownBan(),
});

export default function SuspendedPage() {
	const ban = createMemo(() => queries.ownBan());

	useMetaTags(() => ({ title: "Account suspended" }));

	const ends = () => BanStatus.endsAt(ban().banned);

	return (
		<Main>
			<h2>Account suspended</h2>
			{ban().reason ? <div>Reason: {ban().reason}</div> : null}
			<Show
				when={ends()}
				fallback={
					<div>
						Ends: <i>no end time set</i>
					</div>
				}
			>
				{(endsAt) => (
					<div>
						Ends:{" "}
						<LocaleTime
							date={endsAt()}
							options={{
								month: "numeric",
								day: "numeric",
								year: "numeric",
								hour: "numeric",
								minute: "numeric",
							}}
							inline
						/>
					</div>
				)}
			</Show>
			<LogOutButton class="mt-4" />
		</Main>
	);
}

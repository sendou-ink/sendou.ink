import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { LocaleTime } from "~/components/LocaleTime";
import { Main } from "~/components/Main";
import { LogOutButton } from "~/features/auth/components/LogOutButton";
import { useMetaTags } from "~/hooks/useMetaTags";
import * as queries from "../api/suspended-queries";

export const route = defineFileRoute("/suspended", {
	preload: () => void queries.ownBan(),
});

export default function SuspendedPage() {
	const ban = createMemo(() => queries.ownBan());

	useMetaTags(() => ({ title: "Account suspended" }));

	return (
		<Main>
			<h2>Account suspended</h2>
			{ban().reason ? <div>Reason: {ban().reason}</div> : null}
			<Show
				when={ban().until}
				fallback={
					<div>
						Ends: <i>no end time set</i>
					</div>
				}
			>
				{(until) => (
					<div>
						Ends:{" "}
						<LocaleTime
							date={until()}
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

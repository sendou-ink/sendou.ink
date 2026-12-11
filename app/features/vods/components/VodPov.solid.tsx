// twin-of: VodPov.tsx@19aad59a856a
import { Match, Switch } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { userVodsPage } from "~/utils/urls";
import type { Vod } from "../vods-types";

export function PovUser(props: { pov: Vod["pov"] }) {
	return (
		<Switch>
			<Match when={typeof props.pov === "string" ? props.pov : undefined}>
				{(name) => <div class="text-sm truncate">{name()}</div>}
			</Match>
			<Match
				when={
					props.pov && typeof props.pov !== "string" ? props.pov : undefined
				}
			>
				{(user) => (
					<a href={userVodsPage(user())} class="stack horizontal xs min-w-0">
						<Avatar user={user()} size="xxs" />
						<span class="text-sm font-semi-bold truncate">
							{user().username}
						</span>
					</a>
				)}
			</Match>
		</Switch>
	);
}

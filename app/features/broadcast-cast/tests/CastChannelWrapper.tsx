import type { JSX } from "@solidjs/web";
import { CastChannelContext } from "../broadcast-cast-hooks";

/** Provides the cast channel the dashboard's mutations go to, for rendering its components in a browser test. */
export function CastChannelWrapper(props: { children: JSX.Element }) {
	return (
		<CastChannelContext
			value={() => ({ tournamentId: 1, channel: "sendouink" })}
		>
			{props.children}
		</CastChannelContext>
	);
}

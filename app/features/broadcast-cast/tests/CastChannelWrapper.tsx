import type { JSX } from "@solidjs/web";
import { CastChannelContext } from "../broadcast-cast-hooks";

export function CastChannelWrapper(props: { children: JSX.Element }) {
	return (
		<CastChannelContext
			value={() => ({ tournamentId: 1, channel: "sendouink" })}
		>
			{props.children}
		</CastChannelContext>
	);
}

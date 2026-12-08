// twin-of: ServerIntl.tsx@6404f812ec39
import type { JSX } from "@solidjs/web";
import { type Accessor, createContext, useContext } from "solid-js";

/** What the server knows of how the viewer's browser formats dates, so the server render can format them the same way. */
export interface ServerIntl {
	/** Reported by the browser in a cookie, `null` on a device's very first document request. */
	timezone: string | null;
	/** Language tags of the `Accept-Language` header, most preferred first. */
	acceptedLanguages: string[];
}

const ServerIntlContext = createContext<Accessor<
	ServerIntl | undefined
> | null>(null);

export function ServerIntlProvider(props: {
	value: ServerIntl | undefined;
	children: JSX.Element;
}) {
	return (
		<ServerIntlContext value={() => props.value}>
			{props.children}
		</ServerIntlContext>
	);
}

/** The viewer's date formatting as known on the server, `undefined` outside the app's root (e.g. a component test). */
export function useServerIntl(): Accessor<ServerIntl | undefined> {
	const serverIntl = useContext(ServerIntlContext);

	return () => serverIntl?.();
}

import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { LOG_IN_RETURN_TO_MAX_LENGTH, LOG_IN_URL } from "~/utils/urls";

/** Log in form around the given submit button, returning the user to the current page once logged in. */
export function LogInButtonContainer(props: {
	children: JSX.Element;
	class?: string;
}) {
	const location = useLocation();

	return (
		<form
			action={LOG_IN_URL}
			method="post"
			class={props.class ?? "stack items-center"}
		>
			<input type="hidden" name="returnTo" value={returnToPath(location)} />
			{props.children}
		</form>
	);
}

function returnToPath(location: { pathname: string; search: string }) {
	const path = `${location.pathname}${location.search}`;

	return path.length > LOG_IN_RETURN_TO_MAX_LENGTH ? location.pathname : path;
}

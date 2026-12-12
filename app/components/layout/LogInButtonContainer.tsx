import type { JSX } from "@solidjs/web";
import { LOG_IN_URL } from "~/utils/urls";

export function LogInButtonContainer(props: { children: JSX.Element }) {
	return (
		<form action={LOG_IN_URL} method="post" class="stack items-center">
			{props.children}
		</form>
	);
}

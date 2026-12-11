// twin-of: Redirect.tsx@fbdce851bf51
import { useNavigate } from "@solidjs/router";
import { createEffect } from "solid-js";

export function Redirect(props: { to: string }) {
	const navigate = useNavigate();

	createEffect(
		() => props.to,
		(to) => {
			navigate(to);
		},
	);

	return null;
}

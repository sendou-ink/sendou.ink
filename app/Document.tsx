import type { ParentProps } from "solid-js";

/** The html shell is rendered by the app's root layout, inside the router, so it can follow the matched routes. */
export default function Document(props: ParentProps) {
	return props.children;
}

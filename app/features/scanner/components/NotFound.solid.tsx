// twin-of: NotFound.tsx@3bed43d2541d
/** A view whose session or VoD is no longer in the local store. */
import type { JSX } from "@solidjs/web";
import { SCANNER_PAGE } from "~/utils/urls";
import { scannerSearchParams } from "../scanner-search-params";
import styles from "./NotFound.module.css";

export function NotFound(props: { children: JSX.Element }) {
	return (
		<div class={styles.notFound}>
			<p>{props.children}</p>
			<a href={scannerSearchParams.href(SCANNER_PAGE, {})}>
				← Back to the scanner
			</a>
		</div>
	);
}

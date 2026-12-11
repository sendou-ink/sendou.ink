/**
 * The site-wide loading bar shown while a navigation loads (NProgress, under the top nav). A component
 * showing its own pending state for a navigation it started (the global search's spinner on the picked
 * result) claims that navigation, so the bar doesn't show for it too and play its finish animation
 * over the new page.
 */

import NProgress from "nprogress";

let isLoading = false;
let isClaimed = false;

/** Shows the bar while a navigation loads, unless the navigation was claimed. Called by the root as loading starts and ends. */
export function setLoading(loading: boolean) {
	isLoading = loading;

	if (!loading) {
		isClaimed = false;
		NProgress.done();
		return;
	}

	if (!isClaimed) NProgress.start();
}

/** Takes the bar's place for the navigation being started, call it as the navigation is started (e.g. in the click handler). */
export function claim() {
	isClaimed = true;
}

/** Gives a claimed navigation still loading back to the bar, e.g. when the component showing its pending state closes. */
export function release() {
	if (!isClaimed) return;

	isClaimed = false;
	if (isLoading) NProgress.start();
}

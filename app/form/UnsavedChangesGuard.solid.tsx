// twin-of: UnsavedChangesGuard.tsx@6aa3340acde2
import { type BeforeLeaveEventArgs, useBeforeLeave } from "@solidjs/router";
import { createSignal, onSettled, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";

interface NavigationLocation {
	pathname: string;
	search: string;
	hash: string;
}

/** In-app navigations pass the locations so same-route ones can be ignored; a page unload passes nothing. */
export type UnsavedChangesChecker = (navigation?: {
	currentLocation: NavigationLocation;
	nextLocation: NavigationLocation;
}) => boolean;

const dirtyCheckers = new Set<UnsavedChangesChecker>();

/** Rendered once in root; forms register via `useUnsavedChangesChecker`. */
export function UnsavedChangesGuard() {
	const { t } = useTranslation(["common", "forms"]);
	const [blockedNavigation, setBlockedNavigation] =
		createSignal<BeforeLeaveEventArgs | null>(null);

	useBeforeLeave((event) => {
		if (event.defaultPrevented) return;

		const currentLocation = {
			pathname: event.from.pathname,
			search: event.from.search,
			hash: event.from.hash,
		};
		const nextLocation = navigationTarget(event.to);

		const shouldBlock = nextLocation
			? (currentLocation.pathname !== nextLocation.pathname ||
					currentLocation.search !== nextLocation.search) &&
				hasUnsavedChanges({ currentLocation, nextLocation })
			: hasUnsavedChanges();
		if (!shouldBlock) return;

		event.preventDefault();
		setBlockedNavigation(() => event);
	});

	onSettled(() => {
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!hasUnsavedChanges()) return;
			event.preventDefault();
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	});

	const reset = () => setBlockedNavigation(null);
	const proceed = () => {
		const navigation = blockedNavigation();
		setBlockedNavigation(null);
		navigation?.retry(true);
	};

	return (
		<Show when={blockedNavigation()}>
			<SendouDialog
				heading={t("forms:unsavedChanges.title")}
				onClose={reset}
				isDismissable
			>
				<div class="stack md stack md text-sm text-lighter">
					{t("forms:unsavedChanges.body")}
					<div class="stack horizontal md justify-center">
						<SendouButton variant="outlined" onClick={reset}>
							{t("common:actions.cancel")}
						</SendouButton>
						<SendouButton
							variant="destructive"
							onClick={proceed}
							data-testid="discard-changes-button"
						>
							{t("forms:unsavedChanges.discard")}
						</SendouButton>
					</div>
				</div>
			</SendouDialog>
		</Show>
	);
}

/** Registers a dirty checker while mounted; it reads accessors, so it always sees the latest state. */
export function useUnsavedChangesChecker(checker: UnsavedChangesChecker) {
	onSettled(() => {
		dirtyCheckers.add(checker);
		return () => {
			dirtyCheckers.delete(checker);
		};
	});
}

function hasUnsavedChanges(navigation?: Parameters<UnsavedChangesChecker>[0]) {
	for (const checker of dirtyCheckers) {
		if (checker(navigation)) return true;
	}
	return false;
}

/** The location a navigation goes to, `null` for a history step (`navigate(-1)`) whose target isn't known. */
function navigationTarget(to: string | number): NavigationLocation | null {
	if (typeof to === "number") return null;

	const url = new URL(to, window.location.href);

	return { pathname: url.pathname, search: url.search, hash: url.hash };
}

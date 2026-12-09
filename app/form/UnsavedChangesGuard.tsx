import * as React from "react";
import { useTranslation } from "react-i18next";
import { type Location, useBlocker } from "react-router";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { useLatestRef } from "~/hooks/useLatestRef";
import * as SearchParams from "~/modules/search-params/search-params";

/** In-app navigations pass the locations so same-route ones can be ignored; a page unload passes nothing. */
export type UnsavedChangesChecker = (navigation?: {
	currentLocation: Location;
	nextLocation: Location;
}) => boolean;

/** Added by a toast's redirect and removed again once shown, the page stays the same. */
const TOAST_SEARCH_PARAMS = ["__error", "__success"];

const dirtyCheckers = new Set<UnsavedChangesChecker>();

/** Rendered once in root since react-router allows one active blocker; forms register via `useUnsavedChangesChecker`. */
export function UnsavedChangesGuard() {
	const { t } = useTranslation(["common", "forms"]);

	const blocker = useBlocker(
		({ currentLocation, nextLocation }) =>
			(currentLocation.pathname !== nextLocation.pathname ||
				searchWithoutToast(currentLocation) !==
					searchWithoutToast(nextLocation)) &&
			hasUnsavedChanges({ currentLocation, nextLocation }),
	);

	React.useEffect(() => {
		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (!hasUnsavedChanges()) return;
			event.preventDefault();
		};

		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	}, []);

	if (blocker.state !== "blocked") return null;

	return (
		<SendouDialog
			heading={t("forms:unsavedChanges.title")}
			onClose={() => blocker.reset()}
			isDismissable
		>
			<div className="stack md stack md text-sm text-lighter">
				{t("forms:unsavedChanges.body")}
				<div className="stack horizontal md justify-center">
					<SendouButton variant="outlined" onClick={() => blocker.reset()}>
						{t("common:actions.cancel")}
					</SendouButton>
					<SendouButton
						variant="destructive"
						onClick={() => blocker.proceed()}
						data-testid="discard-changes-button"
					>
						{t("forms:unsavedChanges.discard")}
					</SendouButton>
				</div>
			</div>
		</SendouDialog>
	);
}

/** Registers a dirty checker, always calling its latest version without re-registering every render. */
export function useUnsavedChangesChecker(checker: UnsavedChangesChecker) {
	const checkerRef = useLatestRef(checker);

	React.useEffect(() => {
		const latestChecker: UnsavedChangesChecker = (navigation) =>
			checkerRef.current(navigation);
		dirtyCheckers.add(latestChecker);
		return () => {
			dirtyCheckers.delete(latestChecker);
		};
	}, [checkerRef]);
}

function hasUnsavedChanges(navigation?: Parameters<UnsavedChangesChecker>[0]) {
	for (const checker of dirtyCheckers) {
		if (checker(navigation)) return true;
	}
	return false;
}

function searchWithoutToast(location: Location) {
	return SearchParams.omitFromSearch(TOAST_SEARCH_PARAMS, location.search);
}

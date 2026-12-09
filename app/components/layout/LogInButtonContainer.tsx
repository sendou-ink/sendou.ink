import { useLocation } from "react-router";
import { LOG_IN_RETURN_TO_MAX_LENGTH, LOG_IN_URL } from "~/utils/urls";

/** Log in form around the given submit button, returning the user to the current page once logged in. */
export function LogInButtonContainer({
	children,
	className = "stack items-center",
}: {
	children: React.ReactNode;
	className?: string;
}) {
	const location = useLocation();

	return (
		<form
			action={LOG_IN_URL}
			method="post"
			className={className}
			onSubmit={(event) => {
				// search params written without navigating are only in window.location
				const returnToInput =
					event.currentTarget.elements.namedItem("returnTo");
				if (returnToInput instanceof HTMLInputElement) {
					returnToInput.value = returnToPath(window.location);
				}
			}}
		>
			<input type="hidden" name="returnTo" value={returnToPath(location)} />
			{children}
		</form>
	);
}

function returnToPath({
	pathname,
	search,
}: {
	pathname: string;
	search: string;
}) {
	const path = `${pathname}${search}`;

	return path.length > LOG_IN_RETURN_TO_MAX_LENGTH ? pathname : path;
}

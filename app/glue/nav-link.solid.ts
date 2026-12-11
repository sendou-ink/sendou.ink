/** React Router's `<NavLink>` matching, for links that style or mark themselves as the current page. */

/**
 * Whether a link to `to` is active at `pathname` as `<NavLink>` decides it: the same path (case-insensitive,
 * search and hash ignored) or, without `end`, a path below it. Such a link gets `aria-current="page"`.
 */
export function isNavLinkActive(pathname: string, to: string, end = true) {
	const locationPathname = withoutTrailingSlash(pathname.toLowerCase());
	const toPathname =
		withoutTrailingSlash(to.split(/[?#]/)[0].toLowerCase()) || locationPathname;
	if (locationPathname === toPathname) return true;

	return (
		!end &&
		locationPathname.startsWith(toPathname) &&
		locationPathname.charAt(toPathname.length) === "/"
	);
}

function withoutTrailingSlash(path: string) {
	return path.length > 1 ? path.replace(/\/$/, "") : path;
}

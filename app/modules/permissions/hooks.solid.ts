// twin-of: hooks.ts@f7871f961da4
import type { Accessor } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import type { EntityWithPermissions, Role } from "~/modules/permissions/types";
import { hasPermission } from "./utils";

/** Whether the logged in user has the global role; false when logged out. */
export function useHasRole(role: Role): Accessor<boolean> {
	const user = useUser();

	return () => user()?.roles.includes(role) ?? false;
}

/** Whether the logged in user has the permission on the entity; false when logged out or there is no entity. */
export function useHasPermission<
	T extends EntityWithPermissions,
	K extends keyof T["permissions"],
>(obj: Accessor<T | null | undefined>, permission: K): Accessor<boolean> {
	const user = useUser();

	return () => {
		const entity = obj();
		if (!entity) return false;

		return hasPermission(entity, permission, user());
	};
}

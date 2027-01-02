import type { AssociationIdentifier } from "./associations-constants";

export interface AssociationVisibility {
	forAssociation: AssociationIdentifier;
	notFoundInstructions?: Array<{
		at: Temporal.Instant;
		/** null = public */
		forAssociation: AssociationIdentifier | null;
	}>;
}

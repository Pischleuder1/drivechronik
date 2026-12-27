import {
  and,
  eq,
  isNull,
  or,
} from "drizzle-orm";

import {
  chargeSessions,
} from "./schema.js";

/**
 * Automatic costs may only replace automatic costs.
 * With allowEmpty=true, completely unassigned costs
 * may also be populated.
 *
 * Apply this predicate to the UPDATE itself, not only
 * to the earlier candidate selection.
 */
export function autoChargeCostWriteGuard(
  allowEmpty: boolean,
) {
  const automatic = eq(
    chargeSessions.costSource,
    "auto",
  );

  if (!allowEmpty) {
    return automatic;
  }

  return or(
    automatic,
    and(
      isNull(chargeSessions.cost),
      isNull(chargeSessions.costSource),
    ),
  );
}

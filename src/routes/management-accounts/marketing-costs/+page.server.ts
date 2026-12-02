import { redirect } from "@sveltejs/kit";
import { hasAnyRole, managementAccountsRoles } from "$lib/auth/roles";
import {
  getAuthenticatedUserRole,
  requireAuthenticatedUser,
} from "$lib/server/auth-guards";
import {
  listManagementAccountsBrands,
  loadMarketingCosts,
  resolveManagementAccountsScope,
} from "$lib/services/management-accounts.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const { session } = requireAuthenticatedUser(event);
  const role = await getAuthenticatedUserRole(event);
  if (!hasAnyRole(role, managementAccountsRoles)) {
    redirect(302, "/");
  }

  const user = { id: session.userId, role };
  const scope = await resolveManagementAccountsScope(user);
  return loadMarketingCosts(
    event.url.searchParams.get("company"),
    scope,
    event.url.searchParams.get("month"),
    await listManagementAccountsBrands(user, scope),
    event.url.searchParams.get("brands"),
  );
};

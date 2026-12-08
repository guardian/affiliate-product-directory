import type { Auth } from './types';

/** Whether a user may use the tool: whether they have its permission in the permissions service. */
export const hasAccessPermission = async ({
	email,
	auth,
}: {
	email: string;
	auth: Auth;
}) => {
	const permissions = await auth.listPermissions(email);
	const hasAccess = permissions.includes('affiliate_products_access');
	// For debugging access problems. A casual's permissions are all left out of the list while
	// they're off shift, so they show as none here.
	console.log(JSON.stringify({ user: email, permissions, hasAccess }));
	return hasAccess;
};

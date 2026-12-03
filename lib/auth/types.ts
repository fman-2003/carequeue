/** The display fields of the signed-in user. A UI hint, never a permission check. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  clinicId: string | null;
  profilePicture?: string | null;
}

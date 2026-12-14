import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { staffInvites, users } from './schema.ts';

const OWNER_ADMIN_EMAIL = 'thirukachi14@gmail.com';

export const STAFF_ROLES = [
  'super_admin',
  'admin',
  'store_manager',
  'inventory_staff',
  'billing_staff',
  'delivery_staff',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export function isStaffRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    let assignedRole: string | undefined;

    if (normalizedEmail === OWNER_ADMIN_EMAIL) {
      assignedRole = 'super_admin';
    } else if (normalizedEmail) {
      const inviteRows = await db
        .select()
        .from(staffInvites)
        .where(eq(staffInvites.email, normalizedEmail))
        .limit(1);
      const invite = inviteRows[0];
      if (invite && invite.isActive) {
        assignedRole = invite.role;
      }
    }

    if (existingRows[0]) {
      const current = existingRows[0];
      if (assignedRole && current.role !== assignedRole) {
        const updated = await db
          .update(users)
          .set({ role: assignedRole, email: normalizedEmail || current.email })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      return current;
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        name: displayName?.trim() || normalizedEmail.split('@')[0] || 'Customer',
        role: assignedRole ?? 'customer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          ...(assignedRole ? { role: assignedRole } : {}),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Authentication profile sync failed.', { cause: error });
  }
}

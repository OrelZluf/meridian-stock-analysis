import { clearSessionCookie } from '@/lib/auth';
import { jsonWithCompliance } from '@/lib/serverEngine';

export const dynamic = 'force-dynamic';

export async function POST() {
  return jsonWithCompliance(
    { loggedOut: true },
    200,
    { 'Set-Cookie': clearSessionCookie() }
  );
}

import { isAuthConfigured, verifyAdminRequest } from '../../lib/auth.js';
import { isLocalDevStoreEnabled, isSupabaseConfigured } from '../../lib/supabase.js';

export async function GET(request) {
  try {
    const session = verifyAdminRequest(request);
    return new Response(
      JSON.stringify({
        authenticated: Boolean(session.authenticated),
        username: session.authenticated ? session.username : null,
        authConfigured: isAuthConfigured(),
        supabaseConfigured: isSupabaseConfigured(),
        localDevStore: isLocalDevStoreEnabled()
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      }
    );
  } catch (err) {
    console.error('admin session error:', err);
    return new Response(JSON.stringify({ authenticated: false }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}

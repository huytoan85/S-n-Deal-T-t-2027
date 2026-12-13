import { PRODUCTS_META } from '../lib/products-meta.js';
import { fetchProducts, isLocalDevStoreEnabled, isSupabaseConfigured } from '../lib/supabase.js';

export async function GET() {
  try {
    if (!isSupabaseConfigured() && !isLocalDevStoreEnabled()) {
      return new Response(
        JSON.stringify({ ok: true, source: 'fallback', products: PRODUCTS_META }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
          }
        }
      );
    }

    const rows = await fetchProducts({ includeInactive: false });
    return new Response(
      JSON.stringify({
        ok: true,
        source: isSupabaseConfigured() ? 'supabase' : 'local_memory',
        products: rows
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300'
        }
      }
    );
  } catch (err) {
    console.error('api/products error:', err);
    return new Response(
      JSON.stringify({ ok: false, error: 'Không thể tải danh sách sản phẩm.' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      }
    );
  }
}

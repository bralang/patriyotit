import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase';

// Called by the Vercel cron (see vercel.json) so the Supabase project never
// sits idle for a week — free-tier projects are paused after 7 days without activity.
export async function GET(request: NextRequest) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set.
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const { count, error } = await admin
    .from('projects')
    .select('id', { count: 'exact', head: true });

  if (error) {
    console.error('Keep-alive query failed:', error);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, projects: count, at: new Date().toISOString() });
}

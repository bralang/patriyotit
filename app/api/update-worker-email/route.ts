import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { createAdminClient } from '@/lib/supabase';
import { cookies } from 'next/headers';

// Changes the login email of an existing worker.
// - Worker already linked to an Auth user → the Auth email is changed in place
//   (same password, same user_id, so her identity and history stay intact).
// - Worker not linked yet → the row's email is set and an invite is sent;
//   the handle_new_user trigger links the new Auth user to this row by email.
export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const workerId = Number(body?.workerId);
  const email: string = (body?.email ?? '').trim().toLowerCase();

  if (!workerId || !email) {
    return NextResponse.json({ error: 'workerId and email are required' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'כתובת המייל אינה תקינה' }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: worker, error: workerError } = await admin
    .from('workers')
    .select('id, name, email, user_id')
    .eq('id', workerId)
    .single();
  if (workerError || !worker) {
    return NextResponse.json({ error: 'העובדת לא נמצאה' }, { status: 404 });
  }
  if ((worker.email ?? '').toLowerCase() === email) {
    return NextResponse.json({ ok: true, unchanged: true });
  }

  const { data: taken } = await admin
    .from('workers')
    .select('id')
    .eq('email', email)
    .neq('id', workerId)
    .maybeSingle();
  if (taken) {
    return NextResponse.json({ error: 'המייל הזה כבר משויך לעובדת אחרת' }, { status: 409 });
  }

  if (worker.user_id) {
    const { error } = await admin.auth.admin.updateUserById(worker.user_id, {
      email,
      email_confirm: true,
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('already been registered') || msg.includes('already registered') || error.code === 'email_exists') {
        return NextResponse.json({ error: 'כתובת המייל כבר רשומה במערכת' }, { status: 409 });
      }
      console.error('Update auth email error:', error);
      return NextResponse.json({ error: 'שגיאה בעדכון המייל' }, { status: 500 });
    }
  }

  const { error: updateError } = await admin
    .from('workers')
    .update({ email })
    .eq('id', workerId);
  if (updateError) {
    console.error('Update worker email error:', updateError);
    return NextResponse.json({ error: 'שגיאה בעדכון המייל' }, { status: 500 });
  }

  if (!worker.user_id) {
    const { error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { name: worker.name },
    });
    if (error) {
      console.error('Invite error:', error);
      return NextResponse.json({ error: 'המייל עודכן, אבל שליחת ההזמנה נכשלה' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, invited: true });
  }

  return NextResponse.json({ ok: true });
}

// Supabase Edge Function: delete-account
// Deploy with: supabase functions deploy delete-account
// Secrets: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// The app deletes the user's rows and journal files first, then calls this
// function to remove the auth user itself. The service role key never reaches
// the browser.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });

  try {
    const auth = req.headers.get('Authorization') || '';
    if (!auth.startsWith('Bearer ')) return new Response('Missing sign-in', { status: 401, headers: cors });

    const url = Deno.env.get('SUPABASE_URL') || '';
    const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!url || !service) return new Response('Server is not configured', { status: 500, headers: cors });

    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') || '', {
      global: { headers: { Authorization: auth } }
    });
    const { data, error } = await userClient.auth.getUser();
    if (error || !data || !data.user) return new Response('Not signed in', { status: 401, headers: cors });

    const body = await req.json().catch(() => ({}));
    if (!body || body.confirm !== 'DELETE') return new Response('Confirmation required', { status: 400, headers: cors });

    const admin = createClient(url, service);
    const { error: removeError } = await admin.auth.admin.deleteUser(data.user.id);
    if (removeError) throw removeError;

    return new Response(JSON.stringify({ deleted: true }), {
      headers: { ...cors, 'Content-Type': 'application/json' }
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: String((error && error.message) || error) }), {
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' }
    });
  }
});

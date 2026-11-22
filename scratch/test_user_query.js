const crypto = require('crypto');

const JWT_SECRET = 'super-secret-jwt-token-with-at-least-32-characters-long';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

function createToken(userId, email) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: 'supabase',
    ref: 'RetailIQ',
    role: 'authenticated',
    sub: userId,
    email: email,
    exp: Math.floor(Date.now() / 1000) + 3600,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {}
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

async function queryAsUser(userId, email) {
  const token = createToken(userId, email);
  console.log(`\n========================================`);
  console.log(`Querying as: ${email} (${userId})`);
  console.log(`========================================`);

  // 1. Query business_members directly as login/page.tsx does
  const res1 = await fetch('http://127.0.0.1:54321/rest/v1/business_members?select=business_id&user_id=eq.' + userId + '&limit=1', {
    headers: {
      'apikey': ANON_KEY,
      'Authorization': `Bearer ${token}`
    }
  });
  const data1 = await res1.json();
  console.log('1. login/page.tsx query (business_members limit 1):', res1.status, JSON.stringify(data1));

  // 2. Query business_members with joined businesses as lib/auth.ts does
  const res2 = await fetch('http://127.0.0.1:54321/rest/v1/business_members?select=business_id,role,preferred_currency,businesses(id,name,slug,default_currency,is_archived)&user_id=eq.' + userId, {
    headers: {
      'apikey': ANON_KEY,
      'Authorization': `Bearer ${token}`
    }
  });
  const data2 = await res2.json();
  console.log('2. lib/auth.ts query (with businesses join):', res2.status, JSON.stringify(data2));

  // 3. Query onboarding/page.tsx check
  const res3 = await fetch('http://127.0.0.1:54321/rest/v1/business_members?select=business_id,role,businesses(id,name,slug)&user_id=eq.' + userId, {
    headers: {
      'apikey': ANON_KEY,
      'Authorization': `Bearer ${token}`
    }
  });
  const data3 = await res3.json();
  console.log('3. onboarding/page.tsx query:', res3.status, JSON.stringify(data3));
}

async function main() {
  await queryAsUser('9c9fff69-2555-4268-a2b6-cfe4dac9868c', 'jbc8712@gmail.com');
  await queryAsUser('98081637-6f5b-4f8a-852c-f8eb9180a1c8', 'jbc8824238426@gmail.com');
  await queryAsUser('32b82189-866f-4277-a553-aad7b58ed69d', 'jitendra.12404996@lpu.in');
  await queryAsUser('a0be6d19-4def-44d8-b51d-2cecaaed4f2e', 'tapedim390@forims.com');
}

main().catch(console.error);

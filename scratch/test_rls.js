const { Client } = require('../website/node_modules/pg');

async function checkUser(userId, label) {
  const client = new Client({ connectionString: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });
  await client.connect();
  console.log(`\n=== Testing RLS for ${label} (${userId}) ===`);
  await client.query('SET ROLE authenticated');
  await client.query(`SELECT set_config('request.jwt.claims', '{"sub": "${userId}", "role": "authenticated"}', true)`);
  const uid = await client.query('SELECT auth.uid()');
  console.log('auth.uid():', uid.rows[0].uid);

  const bm = await client.query('SELECT * FROM public.business_members');
  console.log('business_members count:', bm.rows.length);
  for (const r of bm.rows) {
    console.log('  bm:', r.id, r.business_id, r.role);
  }

  const b = await client.query('SELECT * FROM public.businesses');
  console.log('businesses count:', b.rows.length);
  for (const r of b.rows) {
    console.log('  biz:', r.id, r.name, r.slug);
  }

  // Also test the joined query used by getUserBusinessContext
  const joined = await client.query(`
    SELECT bm.business_id, bm.role, b.id as b_id, b.name as b_name, b.slug as b_slug
    FROM public.business_members bm
    LEFT JOIN public.businesses b ON bm.business_id = b.id
    WHERE bm.user_id = '${userId}'
  `);
  console.log('joined query rows:', joined.rows);

  await client.end();
}

async function main() {
  await checkUser('9c9fff69-2555-4268-a2b6-cfe4dac9868c', 'jbc8712@gmail.com');
  await checkUser('98081637-6f5b-4f8a-852c-f8eb9180a1c8', 'jbc8824238426@gmail.com');
}

main().catch(console.error);

// Opens the cash drawer once so every test can take payments.
export default async function globalSetup() {
  const base = `http://127.0.0.1:${process.env.E2E_PORT ?? '4100'}/api/v1`;
  const json = { 'Content-Type': 'application/json' };

  const login = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({ pin: '2222' }),
  });
  const token = ((await login.json()) as { data: { token: string } }).data.token;
  const auth = { ...json, Authorization: `Bearer ${token}` };

  const current = (await (await fetch(`${base}/shifts/current`, { headers: auth })).json()) as {
    data: unknown;
  };
  if (!current.data) {
    const res = await fetch(`${base}/shifts/open`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ openingFloat: 10000 }),
    });
    if (!res.ok) throw new Error(`Could not open the e2e shift: ${res.status}`);
  }
}

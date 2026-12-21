import pg from 'pg';

const base = process.env.BASE_URL ?? 'http://localhost:4000';

// The suites post abuse and injection strings as real users, so refuse to run against a public server by accident.
export function setup() {
  const host = new URL(base).hostname;
  if (!['localhost', '127.0.0.1'].includes(host) && process.env.QA_ALLOW_REMOTE !== '1') {
    throw new Error(`BASE_URL ${base} is not local; set QA_ALLOW_REMOTE=1 to run against it`);
  }
}

// Remove the users the suites created, with their chat and predictions. Needs direct DB access, so it is optional.
export async function teardown() {
  const url = process.env.QA_DATABASE_URL;
  if (!url) {
    console.warn('QA_DATABASE_URL not set: test users and chat left in the target database');
    return;
  }
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const ids = "select id from users where email like 'qa%@example.test'";
    await db.query(`delete from chat_messages where user_id in (${ids})`);
    await db.query(`delete from predictions where user_id in (${ids})`);
    await db.query("delete from users where email like 'qa%@example.test'");
  } finally {
    await db.end();
  }
}

const { Client } = require('pg');

async function checkDb() {
  const client = new Client({
    user: 'orchestrix',
    host: 'localhost',
    database: 'orchestrix_db',
    password: 'orchestrix_pass123!$',
    port: 5432,
  });

  try {
    await client.connect();
    const id = '627c19fa-d8e2-42af-bba0-648dd1433d7a';
    const res = await client.query('SELECT * FROM conversations WHERE id = $1', [id]);
    console.log('Conversation found:', res.rows.length > 0);
    if (res.rows.length > 0) {
      console.log('Data:', res.rows[0]);
    } else {
      console.log('ID not found in conversations table');
    }
  } catch (err) {
    console.error('Error querying DB:', err);
  } finally {
    await client.end();
  }
}

checkDb();

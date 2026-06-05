const { Client } = require('pg');

async function checkUsersAndStores() {
  const client = new Client({
    user: 'orchestrix',
    host: 'localhost',
    database: 'orchestrix_db',
    password: 'orchestrix_pass123!$',
    port: 5432,
  });

  try {
    await client.connect();
    
    console.log('--- USERS ---');
    const usersRes = await client.query('SELECT id, email, role, "assignedStoreId" FROM users');
    console.table(usersRes.rows);

    console.log('--- STORES ---');
    const storesRes = await client.query('SELECT id, name, "ownerId" FROM stores');
    console.table(storesRes.rows);

  } catch (err) {
    console.error('Error querying DB:', err);
  } finally {
    await client.end();
  }
}

checkUsersAndStores();

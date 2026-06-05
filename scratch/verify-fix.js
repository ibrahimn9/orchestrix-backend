const { Client } = require('pg');

async function verifyQuery() {
  const client = new Client({
    user: 'orchestrix',
    host: 'localhost',
    database: 'orchestrix_db',
    password: 'orchestrix_pass123!$',
    port: 5432,
  });

  try {
    await client.connect();
    
    const operatorId = '72765ec1-194c-4296-b223-4da0f6d79ab6';
    console.log(`Verifying query for operator: ${operatorId}`);

    // This simulates what TypeORM does for:
    // this.storesRepository.find({ where: { operators: { id: user.id } } })
    const res = await client.query(`
      SELECT s.id, s.name 
      FROM stores s
      LEFT JOIN users u ON u."assignedStoreId" = s.id
      WHERE u.id = $1
    `, [operatorId]);

    console.log('Result:', res.rows);
    if (res.rows.length === 1 && res.rows[0].name === 'URBAN MODA') {
      console.log('Verification SUCCESS: Correct store found.');
    } else {
      console.error('Verification FAILED: Store not found or multiple stores found.');
    }

  } catch (err) {
    console.error('Error querying DB:', err);
  } finally {
    await client.end();
  }
}

verifyQuery();

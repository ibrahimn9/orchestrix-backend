/**
 * Update database references from .jfif to .jpg
 * (files already converted on disk)
 */
const { Client } = require('pg');
require('dotenv').config();

async function main() {
  const client = new Client({
    host: process.env.DATABASE_HOST,
    port: parseInt(process.env.DATABASE_PORT || '5432'),
    user: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
  });
  await client.connect();

  const res = await client.query(`SELECT id, images FROM products WHERE images::text LIKE '%.jfif%'`);
  console.log(`Found ${res.rows.length} products with .jfif references`);

  for (const row of res.rows) {
    const oldImages = row.images;
    const newImages = oldImages.map(img => img.replace('.jfif', '.jpg'));
    console.log(`  Product ${row.id}: ${JSON.stringify(oldImages)} → ${JSON.stringify(newImages)}`);
    await client.query(`UPDATE products SET images = $1 WHERE id = $2`, [JSON.stringify(newImages), row.id]);
  }

  await client.end();
  console.log('\nDone! All .jfif references updated to .jpg in database');
}

main().catch(console.error);

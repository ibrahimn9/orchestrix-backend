const { Client } = require('pg');
require('dotenv').config();
const c = new Client({
  host: process.env.DATABASE_HOST,
  port: process.env.DATABASE_PORT,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
});
c.connect()
  .then(() => c.query("SELECT tablename FROM pg_tables WHERE schemaname='public'"))
  .then(r => { console.log(r.rows.map(r => r.tablename)); c.end(); });

const { Client } = require('pg');
const fs = require('fs');
const path = require('path');
const OpenAI = require('openai');
require('dotenv').config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

async function updateDescriptions() {
  const client = new Client({
    user: process.env.DATABASE_USER,
    host: process.env.DATABASE_HOST,
    database: process.env.DATABASE_NAME,
    password: process.env.DATABASE_PASSWORD,
    port: process.env.DATABASE_PORT,
  });

  try {
    await client.connect();
    console.log('Connected to database.');

    // Find products with missing descriptions but having images
    const res = await client.query(
      'SELECT id, name, images FROM products WHERE "imageDescription" IS NULL OR "imageDescription" = \'\''
    );

    console.log(`Found ${res.rows.length} products to update.`);

    for (const row of res.rows) {
      if (!row.images || row.images.length === 0) {
        console.log(`Skipping ${row.name} (no images)`);
        continue;
      }

      const imageName = row.images[0];
      const imagePath = path.join(process.cwd(), 'uploads', 'products', path.basename(imageName));

      if (!fs.existsSync(imagePath)) {
        console.warn(`Image not found for ${row.name}: ${imagePath}`);
        continue;
      }

      console.log(`Processing ${row.name}...`);
      const imageBuffer = fs.readFileSync(imagePath);
      const base64Image = imageBuffer.toString('base64');

      try {
        const response = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: "Analyze this product image and return a brief, effective search query string containing the product name, brand, color, and key visual details. No formatting, no labels. Example: Blue Puma running jacket PUMATECH" },
                {
                  type: "image_url",
                  image_url: {
                    url: `data:image/jpeg;base64,${base64Image}`,
                  },
                },
              ],
            },
          ],
        });

        const description = response.choices[0].message.content.trim();
        console.log(`Generated for ${row.name}: ${description}`);

        await client.query(
          'UPDATE products SET "imageDescription" = $1 WHERE id = $2',
          [description, row.id]
        );
        console.log(`Updated ${row.name} successfully.`);
      } catch (err) {
        console.error(`Error generating description for ${row.name}:`, err.message);
      }
    }
  } catch (err) {
    console.error('Database error:', err);
  } finally {
    await client.end();
    console.log('Done.');
  }
}

updateDescriptions();

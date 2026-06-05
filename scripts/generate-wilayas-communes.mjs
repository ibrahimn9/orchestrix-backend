import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read wilayas file and extract the JSON array
const wilayasPath = path.join(__dirname, '../src/modules/customers/data/wilayas.ts');
const wilayasContent = fs.readFileSync(wilayasPath, 'utf8');
// Extract everything between [ and ];
const wilayasArrayMatch = wilayasContent.match(/\[([\s\S]*?)\];/);
const wilayasJsonStr = '[' + wilayasArrayMatch[1] + ']';
const wilayasData = JSON.parse(wilayasJsonStr.replace(/'/g, '"').replace(/,\s*]/g, ']'));

// Read communes file and extract the JSON array
const communesPath = path.join(__dirname, '../src/modules/customers/data/communes.ts');
const communesContent = fs.readFileSync(communesPath, 'utf8');
const communesArrayMatch = communesContent.match(/\[([\s\S]*?)\];/);
const communesJsonStr = '[' + communesArrayMatch[1] + ']';
const communesData = JSON.parse(communesJsonStr.replace(/'/g, '"').replace(/,\s*]/g, ']'));

console.log(`Loaded ${wilayasData.length} wilayas and ${communesData.length} communes`);

// Group communes by wilaya_id
const communesByWilaya = {};
communesData.forEach(commune => {
  const wilayaId = commune.wilaya_id;
  if (!communesByWilaya[wilayaId]) {
    communesByWilaya[wilayaId] = [];
  }
  communesByWilaya[wilayaId].push(commune);
});

// Merge wilayas with their communes
const wilayasWithCommunes = wilayasData.map(wilaya => {
  return {
    ...wilaya,
    communes: communesByWilaya[wilaya.id] || []
  };
});

// Write to JSON file
const outputPath = path.join(__dirname, '../../template-frontend/src/data/wilayas.json');
fs.writeFileSync(outputPath, JSON.stringify(wilayasWithCommunes, null, 2), 'utf8');

console.log(`✓ Successfully generated wilayas.json with ${wilayasWithCommunes.length} wilayas`);
console.log(`✓ Total communes distributed across wilayas`);
console.log(`✓ Output: ${outputPath}`);

// Show sample
const sampleWilaya = wilayasWithCommunes[0];
console.log(`✓ Sample: ${sampleWilaya.name} has ${sampleWilaya.communes.length} communes`);

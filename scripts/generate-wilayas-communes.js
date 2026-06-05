const fs = require('fs');
const path = require('path');

// Read the data files
const wilayasModule = require('../src/modules/customers/data/wilayas.ts');
const communesModule = require('../src/modules/customers/data/communes.ts');

// Extract the actual data arrays
const wilayasData = wilayasModule.wilayasData;
const communesData = communesModule.communesData;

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
console.log(`✓ Total communes: ${communesData.length}`);
console.log(`✓ Output: ${outputPath}`);

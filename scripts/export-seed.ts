// Menulis data awal (SchoolDatabaseState) ke JSON agar bisa dimuat oleh backend PHP.
// Pakai: tsx scripts/export-seed.ts api/seed.json
import fs from 'node:fs';
import {createInitialSeedState} from '../src/data/seedData.ts';

const out = process.argv[2] || 'api/seed.json';
fs.writeFileSync(out, JSON.stringify(createInitialSeedState()));
console.log(`seed ditulis: ${out}`);

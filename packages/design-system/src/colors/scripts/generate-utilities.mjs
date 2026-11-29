/**
 * Script to generate CSS utility classes
 * Run with: node src/colors/scripts/generate-utilities.mjs
 */

import { writeFile, mkdir } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { generateAllUtilities } from '../../../dist/colors/generate-utilities.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = join(__dirname, '../../../dist/utilities.css');

async function main() {
  console.log('Generating CSS utility classes...');

  try {
    // Generate utilities CSS with default configuration
    const css = generateAllUtilities();

    // Ensure output directory exists
    await mkdir(dirname(outputPath), { recursive: true });

    // Write to file
    await writeFile(outputPath, css, 'utf-8');

    console.log(`✅ Generated utilities.css (${css.length} bytes)`);
    console.log(`📄 Output: ${outputPath}`);
  } catch (error) {
    console.error('❌ Error generating utilities:', error);
    process.exit(1);
  }
}

main();

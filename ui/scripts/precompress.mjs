// Precompress text assets in the build output into .br and .gz siblings.
// aiohttp's FileResponse (which serves both index.html and the static routes)
// picks these up automatically when the client sends Accept-Encoding, so the
// server never compresses on the fly and uncompressed transfers disappear.
// Uses only Node built-ins; runs as part of `pnpm run build`.
import { promises as fs } from 'node:fs';
import { join, extname } from 'node:path';
import { brotliCompress, gzip, constants } from 'node:zlib';
import { promisify } from 'node:util';

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const DIST = new URL('../dist/metube/browser', import.meta.url).pathname;
const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.txt', '.json', '.webmanifest', '.xml', '.ico']);
// Below this size the compression header overhead outweighs the savings.
const MIN_SIZE = 1024;

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

let count = 0;
for await (const path of walk(DIST)) {
  const ext = extname(path);
  if (!COMPRESSIBLE.has(ext)) continue;
  const source = await fs.readFile(path);
  if (source.length < MIN_SIZE) continue;
  const [br, gz] = await Promise.all([
    brotliAsync(source, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: source.length,
      },
    }),
    gzipAsync(source, { level: constants.Z_BEST_COMPRESSION }),
  ]);
  // Only keep siblings that actually save bytes.
  if (br.length < source.length) await fs.writeFile(`${path}.br`, br);
  if (gz.length < source.length) await fs.writeFile(`${path}.gz`, gz);
  count += 1;
}
console.log(`precompress: generated .br/.gz siblings for ${count} files`);

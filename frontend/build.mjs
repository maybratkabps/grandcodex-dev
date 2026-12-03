// Gabungkan out/*.js (hasil tsc, urut nama berkas) menjadi satu skrip: public/js/app.js, lalu hapus out/
import { readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
const here = new URL(".", import.meta.url), outDir = new URL("out/", here), target = "public/js/app.js";
const files = readdirSync(outDir).filter(f => f.endsWith(".js")).sort();
const parts = files.map(f => `/* ---- ${f.slice(0, -3)}.ts ---- */\n` + readFileSync(new URL(f, outDir), "utf8").replace(/^"use strict";\n/, ""));
const bundle = '"use strict";\n' + parts.join("\n");
writeFileSync(new URL(target, here), bundle);
rmSync(outDir, { recursive: true, force: true });
console.log(`ok · ${files.length} modul · ${bundle.length} karakter → ${target}`);

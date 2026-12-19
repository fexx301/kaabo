import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
await mkdir("public/dist", { recursive: true });
for (const family of ["dm-sans", "fraunces"]) {
  const dir = "node_modules/@fontsource-variable/" + family;
  await copyFile(dir + "/LICENSE", "public/dist/" + family + "-license.txt");
  for (const face of family === "dm-sans" ? ["normal"] : ["normal", "italic"]) {
    await copyFile(
      dir + "/files/" + family + "-latin-standard-" + face + ".woff2",
      "public/dist/" + family + "-" + face + ".woff2",
    );
  }
}
await build({
  entryPoints: ["ui/app.js"],
  bundle: true,
  platform: "browser",
  target: "es2022",
  format: "iife",
  minify: true,
  legalComments: "linked",
  outfile: "public/dist/kaabo.js",
  logLevel: "info",
});

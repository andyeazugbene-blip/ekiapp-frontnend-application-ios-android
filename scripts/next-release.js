// Sets the numbers for the next store release in every file that holds them.
//
//   npm run release:next -- 1.7.0             screens and logic only
//   npm run release:next -- 1.7.0 --native    a phone package was added, removed or updated
//
// --native also moves the runtime version, so an over-the-air update made for the
// new app never reaches an older app that lacks the new package.
const fs = require("fs");

const [version, ...flags] = process.argv.slice(2);
const files = { app: "app.json", gradle: "android/app/build.gradle", strings: "android/app/src/main/res/values/strings.xml" };
const stop = (message) => { console.error(message); process.exit(1); };

if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || flags.some((flag) => flag !== "--native")) stop("Use: npm run release:next -- 1.7.0 [--native]");

const text = Object.fromEntries(Object.entries(files).map(([name, path]) => [name, fs.readFileSync(path, "utf8")]));
const { expo } = JSON.parse(text.app);
const order = (value) => value.split(".").reduce((sum, part) => sum * 1000 + Number(part), 0);
if (order(version) <= order(expo.version)) stop(`${version} is not newer than ${expo.version}.`);

const iosBuild = Number(expo.ios.buildNumber) + 1;
const androidBuild = expo.android.versionCode + 1;

function replaceOnce(name, pattern, replacement) {
  if ((text[name].match(new RegExp(pattern.source, "g")) ?? []).length !== 1) stop(`${files[name]}: expected exactly one ${pattern.source}. Nothing was changed.`);
  text[name] = text[name].replace(pattern, replacement);
}

replaceOnce("app", /"version": "[^"]+"/, `"version": "${version}"`);
replaceOnce("app", /"buildNumber": "\d+"/, `"buildNumber": "${iosBuild}"`);
replaceOnce("app", /"versionCode": \d+/, `"versionCode": ${androidBuild}`);
replaceOnce("gradle", /versionCode \d+/, `versionCode ${androidBuild}`);
replaceOnce("gradle", /versionName "[^"]+"/, `versionName "${version}"`);
if (flags.includes("--native")) {
  replaceOnce("app", /"runtimeVersion": "[^"]+"/, `"runtimeVersion": "${version}"`);
  replaceOnce("strings", /(<string name="expo_runtime_version">)[^<]+/, `$1${version}`);
}

for (const [name, path] of Object.entries(files)) fs.writeFileSync(path, text[name]);
console.log(`Eki ${version}: iPhone build ${iosBuild}, Android build ${androidBuild}, runtime ${flags.includes("--native") ? version : expo.runtimeVersion}.`);

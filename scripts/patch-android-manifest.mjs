const sdkFile = 'android/variables.gradle';
let sdkConfig = await readFile(sdkFile, 'utf8');

sdkConfig = sdkConfig.replace(
  /minSdkVersion\s*=\s*(\d+)/,
  (_, version) => `minSdkVersion = ${Math.max(26, Number(version))}`
);

await writeFile(sdkFile, sdkConfig);

import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

// Find MainActivity first: the widget classes live in its package.
async function findMainActivity(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) { const hit = await findMainActivity(p); if (hit) return hit; }
    else if (entry.name === 'MainActivity.java') return p;
  }
  return null;
}
const activityFile = await findMainActivity('android/app/src/main/java');
const src = activityFile ? await readFile(activityFile, 'utf8') : '';
const pkgName = src.match(/^package\s+([\w.]+);/m)?.[1] || '';
const pkg = pkgName ? `package ${pkgName};` : '';

const path = 'android/app/src/main/AndroidManifest.xml';
let xml = await readFile(path, 'utf8');

// 1. Permissions and optional hardware features.
const additions = [
  '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '<uses-permission android:name="android.permission.HIGH_SAMPLING_RATE_SENSORS" />',
  '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
  '<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />',
  '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
  '<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />',
  '<uses-feature android:name="android.hardware.sensor.stepcounter" android:required="false" />',
  '<uses-permission android:name="android.permission.health.READ_STEPS" />',
  '<uses-permission android:name="android.permission.health.READ_SLEEP" />',
  '<uses-permission android:name="android.permission.health.READ_HEART_RATE" />',
  '<uses-permission android:name="android.permission.health.READ_RESTING_HEART_RATE" />',
  '<uses-permission android:name="android.permission.health.READ_HEALTH_DATA_HISTORY" />'
];
for (const line of additions) {
  const name = line.match(/android:name="([^"]+)/)?.[1];
  if (name && !xml.includes(`android:name="${name}"`)) {
    const at = xml.indexOf('<application');
    if (at < 0) throw new Error('AndroidManifest.xml has no <application> tag');
    xml = xml.slice(0, at) + line + '\n    ' + xml.slice(at);
  }
}

// 1b. Android 13 and older need this package query to find the Health Connect app.
if (!xml.includes('com.google.android.apps.healthdata')) {
  const at = xml.indexOf('<application');
  if (at < 0) throw new Error('AndroidManifest.xml has no <application> tag');
  xml = xml.slice(0, at) + '<queries>\n        <package android:name="com.google.android.apps.healthdata" />\n    </queries>\n    ' + xml.slice(at);
}

// 2. Register the Thrive auth callback (thrive://auth) so email confirmation and
//    password-reset links open the app. This must happen BEFORE the file is saved.
const activity = xml.match(/<activity\b[\s\S]*?android:name="[^"]*(?:MainActivity|\.MainActivity)"[\s\S]*?>/);
if (!activity) console.warn('Warning: MainActivity <activity> tag not found, so the thrive://auth link could not be added');
if (activity && !xml.includes('android:scheme="thrive"')) {
  const tag = activity[0];
  const filter = `\n            <intent-filter>\n                <action android:name="android.intent.action.VIEW" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <category android:name="android.intent.category.BROWSABLE" />\n                <data android:scheme="thrive" android:host="auth" />\n            </intent-filter>`;
  xml = xml.replace(tag, tag + filter);
}

// 2b. v18/v21: the three home screen widgets (Thrive Today, Thrive steps, quick add).
const widgets = [['ThriveTodayWidget', 'today'], ['ThriveStepsWidget', 'steps'], ['ThriveQuickWidget', 'quick']];
if (!pkgName) console.warn('Warning: MainActivity package not found, so the home screen widgets were not added');
else {
  for (const [cls, key] of widgets) {
    if (xml.includes(`${pkgName}.${cls}"`)) continue;
    const receiver = `    <receiver android:name="${pkgName}.${cls}" android:exported="false" android:label="@string/thrive_widget_${key}_label">\n            <intent-filter>\n                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />\n            </intent-filter>\n            <meta-data android:name="android.appwidget.provider" android:resource="@xml/thrive_widget_${key}_info" />\n        </receiver>\n    `;
    const end = xml.lastIndexOf('</application>');
    if (end < 0) throw new Error('AndroidManifest.xml has no </application> tag');
    xml = xml.slice(0, end) + receiver + xml.slice(end);
  }
}

// 2c. v19: all-day steps. Reads the phone's step counter every 15 minutes, after a restart and before shutdown.
if (pkgName && !xml.includes(`${pkgName}.ThriveStepsReceiver"`)) {
  const receiver = `    <receiver android:name="${pkgName}.ThriveStepsReceiver" android:exported="false">\n            <intent-filter>\n                <action android:name="android.intent.action.BOOT_COMPLETED" />\n                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n                <action android:name="android.intent.action.ACTION_SHUTDOWN" />\n            </intent-filter>\n        </receiver>\n    `;
  const end = xml.lastIndexOf('</application>');
  xml = xml.slice(0, end) + receiver + xml.slice(end);
}

// 3. Save once, after every edit above.
await writeFile(path, xml);
console.log(xml.includes('android:scheme="thrive"') ? 'Permissions and thrive://auth link added to AndroidManifest.xml' : 'Permissions added; thrive://auth link missing');

// 4. Ask for notification permission (Android 13+) when the app starts. Physical activity
//    is asked only when the person turns on all-day steps in Health (v19).
if (!activityFile || !pkg) console.warn('Warning: MainActivity.java not found, so the start-up permission request was not added');
else if (!src.includes('ThriveWidgetPlugin')) {
  const java = `${pkg}

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
    private static final int THRIVE_PERMISSIONS = 7101;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ThriveWidgetPlugin.class);
        registerPlugin(ThriveStepsPlugin.class);
        super.onCreate(savedInstanceState);
        ArrayList<String> ask = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ask.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!ask.isEmpty()) {
            ActivityCompat.requestPermissions(this, ask.toArray(new String[0]), THRIVE_PERMISSIONS);
        }
    }
}
`;
  await writeFile(activityFile, java);
  console.log('Start-up permission request added to ' + activityFile);
}

// 5. v18: copy the widget code and resources into the Android project.
if (activityFile && pkgName) {
  const javaDir = activityFile.slice(0, activityFile.lastIndexOf('/'));
  let ns = '';
  for (const g of ['android/app/build.gradle', 'android/app/build.gradle.kts']) {
    try { ns = (await readFile(g, 'utf8')).match(/namespace\s*=?\s*["']([\w.]+)["']/)?.[1] || ''; if (ns) break; } catch (_) {}
  }
  const rImport = ns && ns !== pkgName ? `import ${ns}.R;` : '';
  for (const name of await readdir('android-widgets/java')) {
    const code = (await readFile(join('android-widgets/java', name), 'utf8')).replace('__PACKAGE__', pkgName).replace('__R_IMPORT__', rImport);
    await writeFile(join(javaDir, name), code);
  }
  for (const folder of await readdir('android-widgets/res')) {
    const to = join('android/app/src/main/res', folder);
    await mkdir(to, { recursive: true });
    for (const name of await readdir(join('android-widgets/res', folder))) await copyFile(join('android-widgets/res', folder, name), join(to, name));
  }
  console.log('Home screen widgets and all-day steps added to ' + javaDir);
}

// 6. Health Connect (@capgo/capacitor-health) needs Android 8.0 (API 26) or newer,
// but the Capacitor template starts at API 24. Raise the project minimum to 26.
{
  const vars = 'android/variables.gradle';
  try {
    let g = await readFile(vars, 'utf8');
    const m = g.match(/minSdkVersion\s*=\s*(\d+)/);
    if (m && Number(m[1]) < 26) {
      g = g.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 26');
      await writeFile(vars, g);
      console.log('minSdkVersion raised from ' + m[1] + ' to 26 in ' + vars);
    } else if (!m) {
      console.warn('minSdkVersion not found in ' + vars + '; set it to 26 by hand.');
    } else {
      console.log('minSdkVersion already ' + m[1]);
    }
  } catch (e) {
    console.warn('Could not read ' + vars + ': ' + (e && e.message));
  }
}

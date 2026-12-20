import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';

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
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
  '<uses-permission android:name="android.permission.HIGH_SAMPLING_RATE_SENSORS" />',
  '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
  '<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />',
  '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
  '<uses-feature android:name="android.hardware.sensor.stepcounter" android:required="false" />',
  '<uses-permission android:name="android.permission.health.READ_STEPS" />',
  '<uses-permission android:name="android.permission.health.READ_SLEEP" />',
  '<uses-permission android:name="android.permission.health.READ_HEART_RATE" />',
  '<uses-permission android:name="android.permission.health.READ_RESTING_HEART_RATE" />',
  '<uses-permission android:name="android.permission.health.READ_HEALTH_DATA_HISTORY" />',
  // v24 Focus mode: usage access (to notice the app in front), display over other apps (block screen) and foreground services.
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.front" android:required="false" />',
  '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
  '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
  '<uses-permission android:name="android.permission.PACKAGE_USAGE_STATS" />',
  '<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />'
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

// 1c. v24: Focus mode lists launchable apps for its picker and always protects phone, messages,
//     emergency dialer and the home screen. Android 11+ only shows packages matched by <queries>.
if (!xml.includes('android.intent.category.HOME')) {
  const at = xml.indexOf('<application');
  if (at < 0) throw new Error('AndroidManifest.xml has no <application> tag');
  const queries = `<queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.HOME" />
        </intent>
        <intent>
            <action android:name="android.intent.action.DIAL" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="smsto" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="sms" />
        </intent>
    </queries>
    `;
  xml = xml.slice(0, at) + queries + xml.slice(at);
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

// 2d. v24: Focus mode. Two special-use foreground services (countdown timer and app guard),
//     the block overlay screen and a boot receiver that restores a running session.
if (pkgName && !xml.includes(`${pkgName}.ThriveFocusGuardService"`)) {
  const focus = `    <service
        android:name="${pkgName}.ThriveFocusService"
        android:exported="false"
        android:foregroundServiceType="specialUse">
        <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Focus timer: keeps a countdown session running and saves it to history when time is up." />
    </service>
    <service
        android:name="${pkgName}.ThriveFocusGuardService"
        android:exported="false"
        android:foregroundServiceType="specialUse">
        <property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Focus guard: covers apps the person chose to block during an active focus session." />
    </service>
    <activity
        android:name="${pkgName}.ThriveFocusOverlayActivity"
        android:exported="false"
        android:excludeFromRecents="true"
        android:launchMode="singleInstance"
        android:configChanges="orientation|screenSize|screenLayout|keyboardHidden"
        android:theme="@android:style/Theme.Black.NoTitleBar.Fullscreen" />
    <receiver android:name="${pkgName}.ThriveFocusBootReceiver" android:exported="false">
        <intent-filter>
            <action android:name="android.intent.action.BOOT_COMPLETED" />
            <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            <action android:name="android.intent.action.QUICKBOOT_POWERON" />
        </intent-filter>
    </receiver>
    `;
  const end = xml.lastIndexOf('</application>');
  if (end < 0) throw new Error('AndroidManifest.xml has no </application> tag');
  xml = xml.slice(0, end) + focus + xml.slice(end);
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
        registerPlugin(ThriveFocusPlugin.class);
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
} else if (!src.includes('ThriveFocusPlugin')) {
  // v24: the project was created by an earlier kit, so only add the Focus plugin registration.
  let next = null;
  if (src.includes('registerPlugin(ThriveStepsPlugin.class);')) {
    next = src.replace('registerPlugin(ThriveStepsPlugin.class);', 'registerPlugin(ThriveStepsPlugin.class);\n        registerPlugin(ThriveFocusPlugin.class);');
  } else if (src.includes('registerPlugin(ThriveWidgetPlugin.class);')) {
    next = src.replace('registerPlugin(ThriveWidgetPlugin.class);', 'registerPlugin(ThriveWidgetPlugin.class);\n        registerPlugin(ThriveFocusPlugin.class);');
  } else if (src.includes('super.onCreate(savedInstanceState);')) {
    next = src.replace('super.onCreate(savedInstanceState);', 'registerPlugin(ThriveFocusPlugin.class);\n        super.onCreate(savedInstanceState);');
  }
  if (next) {
    await writeFile(activityFile, next);
    console.log('ThriveFocus plugin registered in ' + activityFile);
  } else {
    console.warn('Warning: could not add registerPlugin(ThriveFocusPlugin.class) to ' + activityFile + ' - add it before super.onCreate(savedInstanceState) by hand');
  }
}

// 5. v18: copy the widget code and resources into the Android project.
if (activityFile && pkgName) {
  const javaDir = dirname(activityFile);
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

// v25: bundled ML Kit Pose Detection, processed locally even without internet.
// Idempotent for an existing generated Android project.
for (const g of ['android/app/build.gradle', 'android/app/build.gradle.kts']) {
  try {
    let gradle = await readFile(g, 'utf8');
    const original=gradle;
    gradle=gradle.replace(/(versionName\s*=?\s*)["'][^"']+["']/, '$1"25.0.1"').replace(/(versionCode\s*=?\s*)(\d+)/, (_,prefix,code)=>prefix+Math.max(26,Number(code)));
    if (!gradle.includes('com.google.mlkit:pose-detection:')) {
      const dep = g.endsWith('.kts') ? '    implementation("com.google.mlkit:pose-detection:18.0.0-beta5")' : "    implementation 'com.google.mlkit:pose-detection:18.0.0-beta5'";
      if (!/dependencies\s*\{/.test(gradle)) throw Error('No dependencies block in '+g);
      gradle = gradle.replace(/dependencies\s*\{/, m => m + '\n' + dep);
    }
    if(gradle!==original)await writeFile(g,gradle);
    break;
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

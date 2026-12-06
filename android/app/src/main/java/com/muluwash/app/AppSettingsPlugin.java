package com.muluwash.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens this app's system settings so a user who blocked notifications can turn
 * them back on. @capacitor/app has no "open settings" API (the old
 * App.openUrl('package:...') call silently did nothing), so this is a tiny
 * in-app plugin instead of a third-party dependency. JS side: src/lib/appSettings.js.
 */
@CapacitorPlugin(name = "AppSettings")
public class AppSettingsPlugin extends Plugin {

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        String pkg = getContext().getPackageName();

        // Android 8+ (API 26): straight to MULU's notification settings page.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent notif = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
            if (tryStart(notif)) { call.resolve(); return; }
        }

        // Android 7 (minSdk 24) or OEM builds without that screen: the app-info page,
        // which links to notifications.
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", pkg, null));
        if (tryStart(details)) { call.resolve(); return; }

        call.reject("Could not open app settings");
    }

    private boolean tryStart(Intent intent) {
        try {
            getActivity().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }
}

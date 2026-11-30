package com.safebox.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "SafeboxNative")
public class SafeboxNativePlugin extends Plugin {

    private final Handler clipboardHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingClearTask;

    @PluginMethod
    public void exportBackup(PluginCall call) {
        String content = call.getString("content");
        if (content == null || content.isEmpty()) {
            call.reject("Backup content is empty");
            return;
        }
        String filename = call.getString("filename", "safebox-backup.json");

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, filename);

        startActivityForResult(call, intent, "onExportBackupResult");
    }

    @ActivityCallback
    private void onExportBackupResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("saved", false);
            call.resolve(ret);
            return;
        }

        Uri uri = result.getData().getData();
        String content = call.getString("content", "");

        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri)) {
            if (out == null) {
                call.reject("Unable to open output stream");
                return;
            }
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.flush();
            JSObject ret = new JSObject();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save backup: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void copyToClipboard(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("Missing text to copy");
            return;
        }
        int clearAfterMs = call.getInt("clearAfterMs", 20000);

        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            call.reject("Clipboard service unavailable");
            return;
        }

        ClipData clip = ClipData.newPlainText("Safebox", text);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true);
            clip.getDescription().setExtras(extras);
        }
        clipboard.setPrimaryClip(clip);

        if (pendingClearTask != null) {
            clipboardHandler.removeCallbacks(pendingClearTask);
        }

        if (clearAfterMs > 0) {
            final String copied = text;
            pendingClearTask = () -> {
                try {
                    ClipData current = clipboard.getPrimaryClip();
                    if (current != null && current.getItemCount() > 0) {
                        CharSequence currentText = current.getItemAt(0).getText();
                        if (currentText != null && !copied.contentEquals(currentText)) {
                            return;
                        }
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        clipboard.clearPrimaryClip();
                    } else {
                        clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
                    }
                } catch (Exception ignored) {
                    // Ignore security/background clipboard restrictions on older devices.
                }
            };
            clipboardHandler.postDelayed(pendingClearTask, clearAfterMs);
        }

        call.resolve();
    }
}

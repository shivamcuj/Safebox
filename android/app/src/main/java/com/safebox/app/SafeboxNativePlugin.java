package com.safebox.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.provider.OpenableColumns;
import android.webkit.JavascriptInterface;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

@CapacitorPlugin(name = "SafeboxNative")
public class SafeboxNativePlugin extends Plugin {

    private static final class PendingExport {
        final String content;
        final PluginCall pluginCall;
        final String jsCallbackId;

        PendingExport(String content, PluginCall pluginCall, String jsCallbackId) {
            this.content = content;
            this.pluginCall = pluginCall;
            this.jsCallbackId = jsCallbackId;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingClearTask;
    private ActivityResultLauncher<Intent> exportLauncher;
    private PendingExport pendingExport;

    @Override
    public void load() {
        super.load();
        exportLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            this::handleExportResult
        );
        getBridge().getWebView().addJavascriptInterface(this, "SafeboxAndroid");
    }

    @JavascriptInterface
    public void exportBackupDirect(String filename, String content, String callbackId) {
        launchSavePicker(filename, content, null, callbackId);
    }

    @JavascriptInterface
    public void copyToClipboardDirect(String text, int clearAfterMs) {
        performClipboardCopy(text, clearAfterMs, null);
    }

    @PluginMethod
    public void exportBackup(PluginCall call) {
        String content = call.getString("content");
        String filename = call.getString("filename", "safebox-backup.json");
        launchSavePicker(filename, content, call, null);
    }

    @PluginMethod
    public void copyToClipboard(PluginCall call) {
        String text = call.getString("text");
        int clearAfterMs = call.getInt("clearAfterMs", 20000);
        performClipboardCopy(text, clearAfterMs, call);
    }

    private void launchSavePicker(String filename, String content, PluginCall call, String callbackId) {
        if (content == null || content.isEmpty()) {
            rejectExport(call, callbackId, "Backup content is empty");
            return;
        }
        String safeName = (filename == null || filename.isEmpty()) ? "safebox-backup.json" : filename;

        mainHandler.post(() -> {
            if (exportLauncher == null) {
                rejectExport(call, callbackId, "Export launcher is not initialized");
                return;
            }
            if (call != null) {
                getBridge().saveCall(call);
            }
            pendingExport = new PendingExport(content, call, callbackId);

            Intent intent = createSaveDocumentIntent("application/json", safeName);
            try {
                exportLauncher.launch(intent);
            } catch (ActivityNotFoundException primaryEx) {
                try {
                    exportLauncher.launch(createSaveDocumentIntent("*/*", safeName));
                } catch (Exception fallbackEx) {
                    pendingExport = null;
                    rejectExport(call, callbackId, "No file manager available to save backup");
                }
            } catch (Exception ex) {
                pendingExport = null;
                rejectExport(call, callbackId, "Unable to open save picker: " + ex.getMessage());
            }
        });
    }

    private Intent createSaveDocumentIntent(String mimeType, String filename) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        return intent;
    }

    private void handleExportResult(ActivityResult result) {
        PendingExport current = pendingExport;
        pendingExport = null;
        if (current == null) {
            return;
        }

        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            resolveExport(current.pluginCall, current.jsCallbackId, false, null);
            return;
        }

        Uri uri = result.getData().getData();
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri)) {
            if (out == null) {
                rejectExport(current.pluginCall, current.jsCallbackId, "Unable to open selected file");
                return;
            }
            out.write(current.content.getBytes(StandardCharsets.UTF_8));
            out.flush();
            String savedName = queryDisplayName(uri);
            resolveExport(current.pluginCall, current.jsCallbackId, true, savedName);
        } catch (Exception e) {
            rejectExport(current.pluginCall, current.jsCallbackId, "Failed to save backup: " + e.getMessage());
        }
    }

    private String queryDisplayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    return cursor.getString(idx);
                }
            }
        } catch (Exception ignored) {
            // Display name is optional metadata for the confirmation toast.
        }
        return null;
    }

    private void resolveExport(PluginCall call, String callbackId, boolean saved, String filename) {
        if (call != null) {
            JSObject ret = new JSObject();
            ret.put("saved", saved);
            if (filename != null) {
                ret.put("filename", filename);
            }
            call.resolve(ret);
        }
        if (callbackId != null) {
            String js = "window.__safeboxResolveExport && window.__safeboxResolveExport("
                + JSONObject.quote(callbackId)
                + ","
                + saved
                + ","
                + (filename != null ? JSONObject.quote(filename) : "null")
                + ",null)";
            getBridge().eval(js, null);
        }
    }

    private void rejectExport(PluginCall call, String callbackId, String message) {
        if (call != null) {
            call.reject(message);
        }
        if (callbackId != null) {
            String js = "window.__safeboxResolveExport && window.__safeboxResolveExport("
                + JSONObject.quote(callbackId)
                + ",false,null,"
                + JSONObject.quote(message)
                + ")";
            getBridge().eval(js, null);
        }
    }

    private void performClipboardCopy(String text, int clearAfterMs, PluginCall call) {
        if (text == null) {
            if (call != null) call.reject("Missing text to copy");
            return;
        }

        mainHandler.post(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard == null) {
                    if (call != null) call.reject("Clipboard service unavailable");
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
                    mainHandler.removeCallbacks(pendingClearTask);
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
                            // Ignore background clipboard restrictions on older Android versions.
                        }
                    };
                    mainHandler.postDelayed(pendingClearTask, clearAfterMs);
                }

                if (call != null) call.resolve();
            } catch (Exception e) {
                if (call != null) call.reject("Clipboard copy failed: " + e.getMessage());
            }
        });
    }
}

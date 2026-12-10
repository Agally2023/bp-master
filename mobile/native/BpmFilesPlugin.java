package ke.co.victoryfarms.bpmaster;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.app.ActivityCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

// Reads the audit workbooks in the phone's main folders (Documents, Download, Desktop, OneDrive, WhatsApp documents) without a folder picker.
// Android asks once for "All files access" for this app; after that the sync finds the files by itself.
@CapacitorPlugin(name = "BpmFiles")
public class BpmFilesPlugin extends Plugin {
  private static final String[] ROOTS = {"Documents", "Download", "Downloads", "Desktop", "OneDrive", "Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Documents", "WhatsApp/Media/WhatsApp Documents"};
  private static final Pattern EXT = Pattern.compile(".*\\.(xls|xlsx|xlsm|xlsb|csv)$", Pattern.CASE_INSENSITIVE);
  private static final long MAX = 40L * 1024 * 1024;

  private boolean granted() {
    if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
    return getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject o = new JSObject();
    o.put("granted", granted());
    call.resolve(o);
  }

  @PluginMethod
  public void requestAccess(PluginCall call) {
    try {
      if (Build.VERSION.SDK_INT >= 30) {
        Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
      } else {
        ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.READ_EXTERNAL_STORAGE}, 4401);
      }
      call.resolve();
    } catch (Exception e) {
      call.reject("Could not open the access screen: " + e.getMessage());
    }
  }

  private void walk(File dir, int depth, Pattern names, List<File> out) {
    if (out.size() >= 400 || depth > 4) return;
    File[] list = dir.listFiles();
    if (list == null) return;
    for (File f : list) {
      String n = f.getName();
      if (n.startsWith(".") || n.startsWith("~$")) continue;
      if (f.isDirectory()) walk(f, depth + 1, names, out);
      else if (EXT.matcher(n).matches() && names.matcher(n).find()) out.add(f);
      if (out.size() >= 400) return;
    }
  }

  @PluginMethod
  public void scan(PluginCall call) {
    if (!granted()) { call.reject("NOACCESS"); return; }
    String src = call.getString("names", ".");
    Pattern names;
    try { names = Pattern.compile(src.length() > 400 ? "." : src, Pattern.CASE_INSENSITIVE); } catch (Exception e) { names = Pattern.compile("."); }
    File base = Environment.getExternalStorageDirectory();
    List<File> found = new ArrayList<>();
    for (String r : ROOTS) {
      File d = new File(base, r);
      if (d.isDirectory()) walk(d, 0, names, found);
    }
    JSArray arr = new JSArray();
    for (File f : found) {
      JSObject o = new JSObject();
      o.put("path", f.getAbsolutePath());
      o.put("name", f.getName());
      o.put("size", f.length());
      o.put("mtime", f.lastModified());
      arr.put(o);
    }
    JSObject res = new JSObject();
    res.put("files", arr);
    call.resolve(res);
  }

  @PluginMethod
  public void read(PluginCall call) {
    if (!granted()) { call.reject("NOACCESS"); return; }
    try {
      String p = call.getString("path", "");
      File f = new File(p).getCanonicalFile();
      String root = Environment.getExternalStorageDirectory().getCanonicalPath();
      if (!f.getPath().startsWith(root + "/") || !EXT.matcher(f.getName()).matches()) { call.reject("Not an allowed file"); return; }
      if (f.length() > MAX) { call.reject("File is over 40 MB"); return; }
      ByteArrayOutputStream bo = new ByteArrayOutputStream((int) f.length());
      byte[] buf = new byte[65536];
      try (FileInputStream in = new FileInputStream(f)) {
        int k;
        while ((k = in.read(buf)) > 0) bo.write(buf, 0, k);
      }
      JSObject o = new JSObject();
      o.put("data", Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
      call.resolve(o);
    } catch (Exception e) {
      call.reject("Read failed: " + e.getMessage());
    }
  }
}

package ke.co.victoryfarms.bpmaster;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
import android.provider.MediaStore;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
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

  // ---- Save graphs (PNG) and videos (MP4) where the Samsung Gallery (and any gallery app) shows them: Pictures/BP-Master and Movies/BP-Master.
  private final Map<String, Object[]> open = new HashMap<>();

  @PluginMethod
  public void mediaWrite(PluginCall call) {
    String id = call.getString("id", ""), name = call.getString("name", "file"), mime = call.getString("mime", "application/octet-stream"), data = call.getString("data", "");
    boolean first = Boolean.TRUE.equals(call.getBoolean("first", false)), last = Boolean.TRUE.equals(call.getBoolean("last", false));
    try {
      ContentResolver cr = getContext().getContentResolver();
      Object[] st;
      if (first) {
        boolean video = mime.startsWith("video/"), image = mime.startsWith("image/");
        String dir = video ? Environment.DIRECTORY_MOVIES : image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS;
        Uri uri; OutputStream os;
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues v = new ContentValues();
          v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
          v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
          v.put(MediaStore.MediaColumns.RELATIVE_PATH, dir + "/BP-Master");
          v.put(MediaStore.MediaColumns.IS_PENDING, 1);
          Uri coll = video ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
              : image ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
          uri = cr.insert(coll, v);
          if (uri == null) { call.reject("Could not create the file"); return; }
          os = cr.openOutputStream(uri);
        } else {
          File d = new File(Environment.getExternalStoragePublicDirectory(dir), "BP-Master");
          d.mkdirs();
          File f = new File(d, name);
          os = new FileOutputStream(f);
          uri = Uri.fromFile(f);
        }
        st = new Object[]{uri, os};
        open.put(id, st);
      } else st = open.get(id);
      if (st == null) { call.reject("No file is being saved"); return; }
      OutputStream os = (OutputStream) st[1];
      if (data.length() > 0) os.write(Base64.decode(data, Base64.DEFAULT));
      if (last) {
        os.close();
        open.remove(id);
        Uri uri = (Uri) st[0];
        if (Build.VERSION.SDK_INT >= 29) {
          ContentValues v = new ContentValues();
          v.put(MediaStore.MediaColumns.IS_PENDING, 0);
          cr.update(uri, v, null, null);
        } else {
          MediaScannerConnection.scanFile(getContext(), new String[]{uri.getPath()}, new String[]{mime}, null);
        }
        JSObject o = new JSObject();
        o.put("uri", uri.toString());
        call.resolve(o);
      } else call.resolve();
    } catch (Exception e) {
      try { Object[] st = open.remove(id); if (st != null) ((OutputStream) st[1]).close(); } catch (Exception ignore) { }
      call.reject("Save failed: " + e.getMessage());
    }
  }

  // Opens a saved picture or video in Samsung Gallery when it is installed, otherwise in the phone's default gallery or player.
  @PluginMethod
  public void openMedia(PluginCall call) {
    try {
      Intent i = new Intent(Intent.ACTION_VIEW);
      i.setDataAndType(Uri.parse(call.getString("uri", "")), call.getString("mime", "image/*"));
      i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      try {
        Intent s = new Intent(i);
        s.setPackage("com.sec.android.gallery3d");
        getContext().startActivity(s);
      } catch (ActivityNotFoundException nf) {
        getContext().startActivity(i);
      }
      call.resolve();
    } catch (Exception e) {
      call.reject("Could not open: " + e.getMessage());
    }
  }
}

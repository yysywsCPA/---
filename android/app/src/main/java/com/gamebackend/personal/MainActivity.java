package com.gamebackend.personal;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Iterator;

import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

public class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://appassets.androidplatform.net/www/index.html";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#EAF0FA"));
        webView.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setUserAgentString(settings.getUserAgentString() + " GameBackendAndroid/1.0");

        webView.addJavascriptInterface(new AndroidBridge(this), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                if (APP_HOST.equals(uri.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(intent, "选择备份文件"), FILE_CHOOSER_REQUEST);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(webView);
        webView.loadUrl(START_URL);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[] { data.getData() };
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private WebResourceResponse assetNotFound(String mime) {
        return new WebResourceResponse(mime, "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse serveAsset(Uri uri) {
        if (uri == null || !APP_HOST.equals(uri.getHost())) return null;
        String path = uri.getPath();
        if (path == null) return assetNotFound("text/plain");
        while (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty()) path = "www/index.html";
        if (path.contains("..")) return assetNotFound("text/plain");
        String mime = guessMime(path);
        try {
            InputStream is = getAssets().open(path);
            return new WebResourceResponse(mime, "utf-8", is);
        } catch (Exception e) {
            return assetNotFound(mime);
        }
    }

    private String guessMime(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    public class AndroidBridge {
        private final Activity activity;

        AndroidBridge(Activity activity) {
            this.activity = activity;
        }

        private void showToast(final String message) {
            new Handler(Looper.getMainLooper()).post(new Runnable() {
                @Override
                public void run() {
                    Toast.makeText(activity, message, Toast.LENGTH_SHORT).show();
                }
            });
        }

        private String readAll(InputStream is) throws Exception {
            if (is == null) return "";
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            is.close();
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        }

        /** Used by the web app's WebDAV sync client on Android (GET / PUT). */
        @JavascriptInterface
        public String davRequest(String method, String url, String headersJson, String body) {
            // HttpURLConnection 不支持 MKCOL / PROPFIND / PATCH 等 WebDAV / API 方法，改用原始 HTTP 请求
            if ("MKCOL".equalsIgnoreCase(method) || "PROPFIND".equalsIgnoreCase(method) || "PATCH".equalsIgnoreCase(method) || "POST".equalsIgnoreCase(method)) {
                return rawHttpRequest(method, url, headersJson, body);
            }
            HttpURLConnection conn = null;
            try {
                URL u = new URL(url);
                conn = (HttpURLConnection) u.openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(20000);
                conn.setInstanceFollowRedirects(false);
                JSONObject headers = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    conn.setRequestProperty(key, headers.optString(key));
                }
                if ("PUT".equalsIgnoreCase(method)) {
                    conn.setDoOutput(true);
                    byte[] bytes = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
                    conn.setFixedLengthStreamingMode(bytes.length);
                    OutputStream os = conn.getOutputStream();
                    os.write(bytes);
                    os.flush();
                    os.close();
                }
                int status = conn.getResponseCode();
                InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String text = readAll(is);
                JSONObject result = new JSONObject();
                result.put("status", status);
                result.put("body", text);
                return result.toString();
            } catch (Exception e) {
                try {
                    JSONObject result = new JSONObject();
                    result.put("status", 0);
                    result.put("body", "");
                    result.put("error", String.valueOf(e.getMessage()));
                    return result.toString();
                } catch (Exception ignored) {
                    return "{\"status\":0,\"body\":\"\",\"error\":\"network\"}";
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        /** 发送任意方法的 HTTP/HTTPS 请求（支持分块响应），用于 WebDAV MKCOL / PROPFIND 与 API 调用。 */
        private String rawHttpRequest(String method, String urlStr, String headersJson, String body) {
            java.net.Socket socket = null;
            try {
                URL u = new URL(urlStr);
                String protocol = u.getProtocol();
                String host = u.getHost();
                int port = u.getPort() > 0 ? u.getPort() : ("https".equalsIgnoreCase(protocol) ? 443 : 80);
                if ("https".equalsIgnoreCase(protocol)) {
                    SSLSocket ssl = (SSLSocket) SSLSocketFactory.getDefault().createSocket();
                    ssl.connect(new InetSocketAddress(host, port), 20000);
                    ssl.setSoTimeout(20000);
                    ssl.startHandshake();
                    socket = ssl;
                } else {
                    socket = new java.net.Socket();
                    socket.connect(new InetSocketAddress(host, port), 20000);
                    socket.setSoTimeout(20000);
                }
                String path = u.getFile();
                if (path == null || path.isEmpty()) path = "/";
                byte[] bodyBytes = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
                JSONObject headers = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                StringBuilder sb = new StringBuilder();
                sb.append(method).append(" ").append(path).append(" HTTP/1.1\r\n");
                sb.append("Host: ").append(host).append(u.getPort() > 0 ? ":" + port : "").append("\r\n");
                boolean hasConnection = false;
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    String lower = key.toLowerCase();
                    if (lower.equals("host") || lower.equals("content-length")) continue;
                    if (lower.equals("connection")) hasConnection = true;
                    sb.append(key).append(": ").append(headers.optString(key)).append("\r\n");
                }
                if (!hasConnection) sb.append("Connection: close\r\n");
                if (bodyBytes.length > 0 || "PUT".equalsIgnoreCase(method) || "POST".equalsIgnoreCase(method) || "PATCH".equalsIgnoreCase(method)) {
                    sb.append("Content-Length: ").append(bodyBytes.length).append("\r\n");
                }
                sb.append("\r\n");
                OutputStream os = socket.getOutputStream();
                os.write(sb.toString().getBytes(StandardCharsets.UTF_8));
                if (bodyBytes.length > 0) os.write(bodyBytes);
                os.flush();
                InputStream is = socket.getInputStream();
                ByteArrayOutputStream raw = new ByteArrayOutputStream();
                byte[] buf = new byte[4096];
                int n;
                while ((n = is.read(buf)) != -1) raw.write(buf, 0, n);
                byte[] all = raw.toByteArray();
                int headerEnd = -1;
                for (int i = 0; i + 3 < all.length; i++) {
                    if (all[i] == '\r' && all[i + 1] == '\n' && all[i + 2] == '\r' && all[i + 3] == '\n') { headerEnd = i; break; }
                }
                if (headerEnd < 0) throw new Exception("无效的 HTTP 响应");
                String headerText = new String(all, 0, headerEnd, StandardCharsets.ISO_8859_1);
                byte[] bodyRaw = Arrays.copyOfRange(all, headerEnd + 4, all.length);
                String[] lines = headerText.split("\r\n");
                int status = 0;
                if (lines.length > 0) {
                    String[] parts = lines[0].split(" ");
                    if (parts.length > 1) status = Integer.parseInt(parts[1].trim());
                }
                boolean chunked = false;
                for (int i = 1; i < lines.length; i++) {
                    int idx = lines[i].indexOf(':');
                    if (idx > 0 && lines[i].substring(0, idx).trim().equalsIgnoreCase("transfer-encoding")
                            && lines[i].substring(idx + 1).toLowerCase().contains("chunked")) {
                        chunked = true;
                    }
                }
                String text;
                if (chunked) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    int pos = 0;
                    while (pos < bodyRaw.length) {
                        int crlf = -1;
                        for (int i = pos; i + 1 < bodyRaw.length; i++) {
                            if (bodyRaw[i] == '\r' && bodyRaw[i + 1] == '\n') { crlf = i; break; }
                        }
                        if (crlf < 0) break;
                        String sizeLine = new String(bodyRaw, pos, crlf - pos, StandardCharsets.ISO_8859_1).trim();
                        int semi = sizeLine.indexOf(';');
                        if (semi >= 0) sizeLine = sizeLine.substring(0, semi).trim();
                        int size = Integer.parseInt(sizeLine, 16);
                        pos = crlf + 2;
                        if (size == 0) break;
                        if (pos + size > bodyRaw.length) size = bodyRaw.length - pos;
                        out.write(bodyRaw, pos, size);
                        pos += size + 2;
                    }
                    text = new String(out.toByteArray(), StandardCharsets.UTF_8);
                } else {
                    text = new String(bodyRaw, StandardCharsets.UTF_8);
                }
                JSONObject result = new JSONObject();
                result.put("status", status);
                result.put("body", text);
                return result.toString();
            } catch (Exception e) {
                try {
                    JSONObject result = new JSONObject();
                    result.put("status", 0);
                    result.put("body", "");
                    result.put("error", String.valueOf(e.getMessage()));
                    return result.toString();
                } catch (Exception ignored) {
                    return "{\"status\":0,\"body\":\"\",\"error\":\"network\"}";
                }
            } finally {
                if (socket != null) {
                    try { socket.close(); } catch (Exception ignored) { }
                }
            }
        }

        /** Save exported backup into the phone's Downloads/游戏代肝个人后台 folder. */
        @JavascriptInterface
        public String saveTextFile(String filename, String content, String mime) {
            try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/json" : mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/游戏代肝个人后台");
                Uri uri = activity.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new Exception("无法创建文件");
                OutputStream os = activity.getContentResolver().openOutputStream(uri);
                if (os == null) throw new Exception("无法写入文件");
                os.write(content.getBytes(StandardCharsets.UTF_8));
                os.flush();
                os.close();
                showToast("已保存到 下载/游戏代肝个人后台/" + filename);
                return "ok";
            } catch (Exception e) {
                showToast("保存失败：" + e.getMessage());
                return "error";
            }
        }
    }
}

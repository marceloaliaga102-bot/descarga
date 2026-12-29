package com.descargav.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.text.Spannable;
import android.text.SpannableString;
import android.text.style.ForegroundColorSpan;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://descarga-eta.vercel.app/";
    private static final String HOME_HOST = "descarga-eta.vercel.app";
    private static final int REQUEST_STORAGE = 1001;

    private WebView webView;
    private View splash;
    private PendingDownload pendingDownload;

    private static final class PendingDownload {
        final String url;
        final String userAgent;
        final String contentDisposition;
        final String mimeType;
        final String suggestedName;

        PendingDownload(String url, String userAgent, String contentDisposition,
                        String mimeType, String suggestedName) {
            this.url = url;
            this.userAgent = userAgent;
            this.contentDisposition = contentDisposition;
            this.mimeType = mimeType;
            this.suggestedName = suggestedName;
        }
    }

    private final class DownloadBridge {
        @JavascriptInterface
        public void download(String url, String suggestedName) {
            if (url == null) {
                return;
            }

            Uri uri;
            try {
                uri = Uri.parse(url);
            } catch (Exception ignored) {
                return;
            }

            if (!"https".equalsIgnoreCase(uri.getScheme())
                    || !HOME_HOST.equalsIgnoreCase(uri.getHost())) {
                return;
            }

            String path = uri.getPath();
            if (path == null || !path.startsWith("/api/download")) {
                return;
            }

            final String safeUrl = url;
            final String safeName = suggestedName == null ? "" : suggestedName;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    requestOrEnqueue(new PendingDownload(safeUrl, null, null, null, safeName));
                }
            });
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#08090C"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#08090C"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        CookieManager.getInstance().setAcceptCookie(true);
        webView.addJavascriptInterface(new DownloadBridge(), "DescargAVApp");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 55) {
                    hideSplash();
                }
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();

                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    if (HOME_HOST.equalsIgnoreCase(uri.getHost())) {
                        return false;
                    }
                    openExternally(uri);
                    return true;
                }

                if ("mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
                    openExternally(uri);
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                hideSplash();
                view.evaluateJavascript(
                        "(function(){"
                                + "document.querySelectorAll('a[target]').forEach(function(a){a.removeAttribute('target');});"
                                + "document.documentElement.classList.add('is-app');"
                                + "})();",
                        null);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    hideSplash();
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                requestOrEnqueue(new PendingDownload(
                        url, userAgent, contentDisposition, mimeType, null));
            }
        });

        if (savedInstanceState == null) {
            webView.loadUrl(HOME_URL);
        } else {
            webView.restoreState(savedInstanceState);
            hideSplash();
        }
    }

    private void requestOrEnqueue(PendingDownload download) {
        if (Build.VERSION.SDK_INT < 29
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            pendingDownload = download;
            requestPermissions(
                    new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    REQUEST_STORAGE);
            return;
        }

        enqueueDownload(download);
    }

    private View buildSplash() {
        LinearLayout splashView = new LinearLayout(this);
        splashView.setOrientation(LinearLayout.VERTICAL);
        splashView.setGravity(Gravity.CENTER);
        splashView.setBackgroundColor(Color.parseColor("#08090C"));

        TextView wordmark = new TextView(this);
        SpannableString label = new SpannableString("DescargAV");
        label.setSpan(new ForegroundColorSpan(Color.parseColor("#D8FF66")),
                7, 9, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
        wordmark.setText(label);
        wordmark.setTextSize(26);
        wordmark.setLetterSpacing(-0.03f);
        wordmark.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        wordmark.setTextColor(Color.parseColor("#F3F4EE"));
        splashView.addView(wordmark);

        ProgressBar progress = new ProgressBar(this);
        int size = dp(26);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(size, size);
        progressParams.topMargin = dp(22);
        splashView.addView(progress, progressParams);

        return splashView;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void hideSplash() {
        if (splash == null || splash.getVisibility() != View.VISIBLE) {
            return;
        }

        splash.animate()
                .alpha(0f)
                .setDuration(180)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        splash.setVisibility(View.GONE);
                    }
                })
                .start();
    }

    private void openExternally(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "No hay una app para abrir este enlace.", Toast.LENGTH_SHORT).show();
        }
    }

    private void enqueueDownload(PendingDownload download) {
        String fileName = download.suggestedName;
        if (fileName == null || fileName.trim().isEmpty()) {
            fileName = URLUtil.guessFileName(
                    download.url, download.contentDisposition, download.mimeType);
        }
        fileName = safeFileName(fileName, download.url, download.mimeType);

        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(download.url));
            request.setTitle(fileName);
            request.setDescription("DescargAV");
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);

            if (download.mimeType != null && !download.mimeType.isEmpty()) {
                request.setMimeType(download.mimeType);
            }
            if (download.userAgent != null && !download.userAgent.isEmpty()) {
                request.addRequestHeader("User-Agent", download.userAgent);
            }

            String cookie = CookieManager.getInstance().getCookie(download.url);
            if (cookie != null && !cookie.isEmpty()) {
                request.addRequestHeader("Cookie", cookie);
            }

            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) {
                throw new IllegalStateException("DownloadManager unavailable");
            }
            manager.enqueue(request);
            Toast.makeText(this, "Descargando en segundo plano…", Toast.LENGTH_SHORT).show();
        } catch (Exception error) {
            Toast.makeText(this, "No se pudo iniciar la descarga.", Toast.LENGTH_SHORT).show();
            openExternally(Uri.parse(download.url));
        }
    }

    private String safeFileName(String candidate, String url, String mimeType) {
        String fileName = candidate == null ? "" : candidate.trim();
        String extension = extensionFor(url, mimeType);

        if (fileName.isEmpty() || fileName.startsWith("download")) {
            String id = Uri.parse(url).getQueryParameter("id");
            fileName = "DescargAV - " + (id == null ? "video" : id) + "." + extension;
        }

        fileName = fileName.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (!fileName.matches("(?i).*\\.(mp3|mp4)$")) {
            fileName += "." + extension;
        }
        if (fileName.length() > 120) {
            int dot = fileName.lastIndexOf('.');
            String ext = dot >= 0 ? fileName.substring(dot) : "." + extension;
            fileName = fileName.substring(0, Math.max(1, 120 - ext.length())) + ext;
        }
        if (fileName.isEmpty()) {
            fileName = "DescargAV." + extension;
        }
        return fileName;
    }

    private String extensionFor(String url, String mimeType) {
        if (mimeType != null) {
            if (mimeType.startsWith("audio/")) {
                return "mp3";
            }
            if (mimeType.startsWith("video/")) {
                return "mp4";
            }
        }
        String format = Uri.parse(url).getQueryParameter("format");
        return "mp4".equalsIgnoreCase(format) ? "mp4" : "mp3";
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);

        if (requestCode != REQUEST_STORAGE) {
            return;
        }

        PendingDownload download = pendingDownload;
        pendingDownload = null;
        if (download == null) {
            return;
        }

        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            enqueueDownload(download);
        } else {
            Toast.makeText(this, "Permite el almacenamiento para guardar el archivo.", Toast.LENGTH_LONG).show();
            openExternally(Uri.parse(download.url));
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}

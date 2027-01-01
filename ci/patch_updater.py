#!/usr/bin/env python3
"""Installation des mises à jour depuis l'app (android/ régénéré au build).

Même principe que l'app Recettes : www/update-check.js signale la nouvelle
version, puis ce plugin natif télécharge l'APK de la release GitHub et ouvre
l'installeur Android. Ajoute le plugin, la permission
REQUEST_INSTALL_PACKAGES, le FileProvider, l'enregistrement dans MainActivity
et la gestion du bouton retour. Idempotent.
"""
import os
import re

PKG_DIR = "android/app/src/main/java/com/laurent/jeconstruis"
MF = "android/app/src/main/AndroidManifest.xml"
RES_XML = "android/app/src/main/res/xml"

PLUGIN_JAVA = """package com.laurent.jeconstruis;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Mise à jour in-app (même principe que Recettes) : télécharge l'APK de la
 * release GitHub dans le cache puis ouvre l'installeur Android.
 */
@CapacitorPlugin(name = "UpdatePlugin")
public class UpdatePlugin extends Plugin {

    // Seules les releases de ce dépôt sont acceptées.
    private static final String SOURCE = "https://github.com/laurentsar/je-construis/releases/download/";

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String apkUrl = call.getString("url");
        if (apkUrl == null || !apkUrl.startsWith(SOURCE)) {
            call.reject("Adresse de mise à jour refusée");
            return;
        }

        Context ctx = getContext();
        File apkFile = new File(ctx.getCacheDir(), "je-construis-update.apk");

        new Thread(() -> {
            try {
                downloadFile(apkUrl, apkFile);
                getActivity().runOnUiThread(() -> {
                    try {
                        installApk(ctx, apkFile);
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Installation impossible : " + e.getMessage());
                    }
                });
            } catch (Exception e) {
                call.reject("Erreur de téléchargement : " + e.getMessage());
            }
        }).start();
    }

    // Les assets GitHub redirigent vers un autre domaine : on suit les redirections à la main.
    private void downloadFile(String urlStr, File dest) throws IOException {
        URL url = new URL(urlStr);
        int maxRedirects = 5;
        HttpURLConnection conn = null;
        while (maxRedirects-- > 0) {
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(90_000);
            conn.connect();
            int code = conn.getResponseCode();
            if (code >= 300 && code < 400) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                url = new URL(url, location);
            } else if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IOException("HTTP " + code);
            } else {
                break;
            }
        }
        if (conn == null) throw new IOException("Connexion impossible");
        try (InputStream in = conn.getInputStream();
             FileOutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[16_384];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        } finally {
            conn.disconnect();
        }
    }

    private void installApk(Context ctx, File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            ctx, ctx.getPackageName() + ".fileprovider", apkFile);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        ctx.startActivity(intent);
    }
}
"""

FILE_PATHS_XML = """<?xml version="1.0" encoding="utf-8"?>
<!-- Chemins exposés par le FileProvider : uniquement le cache de l'app, où
     UpdatePlugin dépose l'APK téléchargée avant de lancer l'installateur. -->
<paths>
    <cache-path name="updates" path="." />
</paths>
"""


def write_if_changed(path, content):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path) and open(path).read() == content:
        print(os.path.basename(path), ": inchangé")
        return
    open(path, "w").write(content)
    print(os.path.basename(path), ": écrit")


def patch_manifest():
    s = open(MF).read()
    changed = False

    if "REQUEST_INSTALL_PACKAGES" not in s:
        s = re.sub(r"(</manifest>)",
                   '    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n\\1',
                   s, count=1)
        changed = True
        print("manifeste : permission REQUEST_INSTALL_PACKAGES ajoutée")

    if "${applicationId}.fileprovider" not in s:
        provider = (
            '        <provider\n'
            '            android:name="androidx.core.content.FileProvider"\n'
            '            android:authorities="${applicationId}.fileprovider"\n'
            '            android:exported="false"\n'
            '            android:grantUriPermissions="true">\n'
            '            <meta-data\n'
            '                android:name="android.support.FILE_PROVIDER_PATHS"\n'
            '                android:resource="@xml/file_paths" />\n'
            '        </provider>\n'
        )
        s = re.sub(r"([ \t]*</application>)", provider + r"\1", s, count=1)
        changed = True
        print("manifeste : FileProvider déclaré")

    if changed:
        open(MF, "w").write(s)
    else:
        print("manifeste : déjà à jour pour la mise à jour d'APK")


MAIN_JAVA = """public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(UpdatePlugin.class);
        super.onCreate(savedInstanceState);
        // Bouton retour : revient à l'écran précédent de l'app (history JS),
        // ou quitte depuis l'accueil. Capacitor seul quitterait toujours.
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                android.webkit.WebView web = getBridge().getWebView();
                if (web.canGoBack()) web.goBack();
                else finish();
            }
        });
    }
}
"""


def patch_main_activity():
    p = PKG_DIR + "/MainActivity.java"
    s = open(p).read()
    if "registerPlugin(UpdatePlugin.class)" in s:
        print("MainActivity.java : déjà à jour")
        return
    s2 = re.sub(r"public class MainActivity extends BridgeActivity \{\s*\}\n?", lambda m: MAIN_JAVA, s)
    if s2 == s:
        raise SystemExit("MainActivity.java : point d'insertion introuvable")
    open(p, "w").write(s2)
    print("MainActivity.java : UpdatePlugin et bouton retour ajoutés")


write_if_changed(PKG_DIR + "/UpdatePlugin.java", PLUGIN_JAVA)
write_if_changed(RES_XML + "/file_paths.xml", FILE_PATHS_XML)
patch_manifest()
patch_main_activity()

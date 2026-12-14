package com.chessclone.app;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.tasks.Task;

@CapacitorPlugin(name = "NativeGoogleAuth")
public class NativeGoogleAuthPlugin extends Plugin {

    private static final String FALLBACK_WEB_CLIENT_ID =
        "653817606578-3v6j1eoubd0bdf33t4skrqrbo217bbnf.apps.googleusercontent.com";

    private String resolveWebClientId() {
        int resId = getContext()
            .getResources()
            .getIdentifier("default_web_client_id", "string", getContext().getPackageName());
        if (resId != 0) {
            String value = getContext().getString(resId);
            if (value != null && !value.trim().isEmpty()) {
                return value.trim();
            }
        }
        return FALLBACK_WEB_CLIENT_ID;
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable for Google Sign-In.");
            return;
        }

        String webClientId = resolveWebClientId();
        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(webClientId)
            .requestEmail()
            .build();

        GoogleSignInClient client = GoogleSignIn.getClient(activity, gso);
        Intent signInIntent = client.getSignInIntent();
        startActivityForResult(call, signInIntent, "handleGoogleSignInResult");
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        String webClientId = resolveWebClientId();
        GoogleSignInOptions gso = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(webClientId)
            .requestEmail()
            .build();
        GoogleSignIn.getClient(activity, gso)
            .signOut()
            .addOnCompleteListener(activity, ignored -> call.resolve());
    }

    @ActivityCallback
    private void handleGoogleSignInResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        Intent data = result.getData();
        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            String idToken = account != null ? account.getIdToken() : null;
            if (idToken == null || idToken.trim().isEmpty()) {
                call.reject("Google account returned without an ID token.");
                return;
            }

            JSObject ret = new JSObject();
            ret.put("idToken", idToken);
            if (account.getEmail() != null) ret.put("email", account.getEmail());
            if (account.getDisplayName() != null) ret.put("displayName", account.getDisplayName());
            if (account.getPhotoUrl() != null) ret.put("photoUrl", account.getPhotoUrl().toString());
            call.resolve(ret);
        } catch (ApiException ex) {
            int code = ex.getStatusCode();
            if (code == GoogleSignInStatusCodes.SIGN_IN_CANCELLED) {
                call.reject("USER_CANCELED");
            } else if (code == CommonStatusCodes.DEVELOPER_ERROR) {
                call.reject(
                    "Google Sign-In config error (10): APK signing SHA-1 does not match Firebase Android app."
                );
            } else if (code == CommonStatusCodes.NETWORK_ERROR) {
                call.reject("Network error during Google Sign-In. Check internet connection.");
            } else {
                call.reject("Google Sign-In failed (code " + code + "): " + ex.getMessage());
            }
        }
    }
}

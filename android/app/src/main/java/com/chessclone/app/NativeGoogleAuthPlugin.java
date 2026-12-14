package com.chessclone.app;

import android.app.Activity;
import android.os.CancellationSignal;
import androidx.annotation.NonNull;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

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
        CredentialManager credentialManager = CredentialManager.create(activity);

        GetSignInWithGoogleOption signInOption = new GetSignInWithGoogleOption.Builder(webClientId)
            .build();
        GetCredentialRequest primaryRequest = new GetCredentialRequest.Builder()
            .addCredentialOption(signInOption)
            .build();

        credentialManager.getCredentialAsync(
            activity,
            primaryRequest,
            new CancellationSignal(),
            activity.getMainExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse result) {
                    handleCredentialSuccess(call, result);
                }

                @Override
                public void onError(@NonNull GetCredentialException err) {
                    if (err instanceof GetCredentialCancellationException) {
                        call.reject("USER_CANCELED");
                        return;
                    }
                    if (err instanceof NoCredentialException) {
                        fallbackToGoogleIdOption(activity, credentialManager, webClientId, call);
                        return;
                    }
                    call.reject(err.getMessage() != null ? err.getMessage() : "Google sign-in failed.");
                }
            }
        );
    }

    private void fallbackToGoogleIdOption(
        Activity activity,
        CredentialManager credentialManager,
        String webClientId,
        PluginCall call
    ) {
        GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(webClientId)
            .build();
        GetCredentialRequest fallbackRequest = new GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build();

        credentialManager.getCredentialAsync(
            activity,
            fallbackRequest,
            new CancellationSignal(),
            activity.getMainExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse result) {
                    handleCredentialSuccess(call, result);
                }

                @Override
                public void onError(@NonNull GetCredentialException err) {
                    if (err instanceof GetCredentialCancellationException) {
                        call.reject("USER_CANCELED");
                        return;
                    }
                    call.reject(err.getMessage() != null ? err.getMessage() : "No Google account available.");
                }
            }
        );
    }

    private void handleCredentialSuccess(PluginCall call, GetCredentialResponse result) {
        Credential credential = result.getCredential();
        if (
            credential instanceof CustomCredential &&
            GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())
        ) {
            try {
                GoogleIdTokenCredential googleCred = GoogleIdTokenCredential.createFrom(credential.getData());
                JSObject ret = new JSObject();
                ret.put("idToken", googleCred.getIdToken());
                ret.put("email", googleCred.getId());
                ret.put("displayName", googleCred.getDisplayName());
                if (googleCred.getProfilePictureUri() != null) {
                    ret.put("photoUrl", googleCred.getProfilePictureUri().toString());
                }
                call.resolve(ret);
                return;
            } catch (Exception ex) {
                call.reject("Failed to parse Google ID token: " + ex.getMessage());
                return;
            }
        }
        call.reject("Unexpected credential type returned by Android.");
    }
}

# NIMO FASHION — Deployment, Android Testing & Play Store Build Guide

## 1. Current Web App URL Status (Checked)
- **Development Preview URL**: `https://ais-dev-nzg3k7tp2ieem4rfj5ympc-743454389904.asia-east1.run.app`
  - Protected by Google AI Studio preview authentication (`302` redirect). **Do not** ship this URL in the Play Store APK/AAB because public customers cannot access it.
- **Shared / Production App URL**: `https://ais-pre-nzg3k7tp2ieem4rfj5ympc-743454389904.asia-east1.run.app`
  - Currently returns `HTTP 404` because the web app has **not been deployed/published yet**.

---

## 2. Step 1 — Deploy the NIMO FASHION Web App (Required First)
Before building your release Android APK or AAB, deploy the existing web app to public HTTPS:

### Option A: Deploy via Google AI Studio (Recommended)
1. Click **Deploy** (Cloud Run / Share) in the Google AI Studio toolbar.
2. Confirm your production environment secrets (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, etc.) are configured in the Cloud Run / Secrets panel.
3. Wait for deployment to finish and copy the live HTTPS URL (for example, `https://ais-pre-nzg3k7tp2ieem4rfj5ympc-743454389904.asia-east1.run.app` or your Cloud Run service URL).
4. Open that URL in an Incognito browser window and verify the NIMO FASHION storefront loads with `200 OK` without asking for a Google AI Studio login.

### Option B: Deploy to Your Own Cloud Run / Node.js Host
1. Build the production frontend:
   ```bash
   npm install
   npm run build
   ```
2. Start the production Express + SQLite server (`NODE_ENV=production`):
   ```bash
   NODE_ENV=production PORT=3000 npm start
   ```
3. Host behind an HTTPS domain (Cloud Run, Nginx + Let's Encrypt, etc.) with persistent storage for `data/nimo_fashion.db` and `uploads/`.

### Configure the Android Project URL
Open `android-app/gradle.properties` and verify `NIMO_WEB_APP_URL` matches your live HTTPS URL:
```properties
NIMO_WEB_APP_URL=https://ais-pre-nzg3k7tp2ieem4rfj5ympc-743454389904.asia-east1.run.app
```

---

## 3. Step 2 — Open & Test on an Android Phone (Android 10+)
1. Install **Android Studio** (Ladybug / Meerkat or newer) with **Android SDK 35** (`compileSdk 35`, `minSdk 29` for Android 10+).
2. In Android Studio, choose **File > Open** and select the `android-app/` directory.
3. Let Gradle sync and download dependencies.
4. Enable **Developer Options** and **USB Debugging** on your Android phone, connect via USB, and click **Run ('app')** to test:
   - Customer login/registration & Account Settings
   - Admin login & product photo uploads
   - Product browsing, search, cart & checkout
   - UPI payment intent launch (PhonePe / GPay / Paytm / BHIM) & QR download
   - Membership, Lookbook Reels video upload/playback, Delivery Boy dashboard & order tracking
   - Android Back button navigation & pull-to-refresh

---

## 4. Step 3 — Create a Release Keystore (Keep Secret)
Run `keytool` inside the `android-app/` directory (or use **Android Studio > Build > Generate Signed Bundle / APK**):
```bash
keytool -genkey -v \
  -keystore nimo-release-key.jks \
  -alias nimo-upload-key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000
```
Then copy `keystore.properties.example` to `keystore.properties` and fill in your passwords:
```properties
storeFile=nimo-release-key.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=nimo-upload-key
keyPassword=YOUR_KEY_PASSWORD
```
Never commit `nimo-release-key.jks` or `keystore.properties` to version control.

---

## 5. Step 4 — Build Signed APK & Play Store AAB

### Using Android Studio UI
1. Select **Build > Generate Signed Bundle / APK...**
2. Choose **Android App Bundle** (for Google Play Store) or **APK** (for direct phone testing).
3. Select your `nimo-release-key.jks`, enter passwords, choose the **release** build variant, and finish.
   - Output AAB: `android-app/app/build/outputs/bundle/release/app-release.aab`
   - Output APK: `android-app/app/build/outputs/apk/release/app-release.apk`

### Using Gradle CLI
- Build **Signed Release APK** (direct install on Android phones):
  ```bash
  ./gradlew assembleRelease
  ```
- Build **Signed Release AAB** (required for Google Play Store upload):
  ```bash
  ./gradlew bundleRelease
  ```

---

## 6. Step 5 — Google Play Store Publishing Checklist
1. Enroll in **Google Play Console** and create the **NIMO FASHION** app listing (`com.nimofashion.app`).
2. Upload `app-release.aab` to an **Internal Testing** track first and verify login, checkout, UPI payments, and file uploads on real devices.
3. Opt into **Play App Signing** (recommended by Google Play).
4. Complete **App Content** declarations:
   - Privacy Policy URL (hosted on your HTTPS domain)
   - Data Safety form (Customer name, email/mobile, delivery addresses, order history)
   - Content rating & target audience
5. Submit for Google Play review and promote to Production.

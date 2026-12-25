# Store release

One command builds the iPhone and Android apps on Expo and sends them to Apple and Google.

## Set up once

Only the account owners can do this. Never put these keys in the project, a chat or an email. Run the commands in the `app` folder.

### 1. Update the Expo tool

Version 20 can't read release files any more.

```powershell
npm install -g eas-cli@latest
```

### 2. Put the Android signing key on Expo

Google accepts updates only when they are signed with the key Eki already uses. This copies that key from this computer.

```powershell
eas credentials --platform android
```

1. Choose the `production` profile.
2. Choose **Credentials.json: Upload/Download credentials between EAS servers and your local json**.
3. Choose **Upload credentials from credentials.json to EAS**.

Never choose to generate a new keystore. Google would refuse the app. Keep a backup of the key somewhere other than this computer.

### 3. Let Expo send to Google Play

1. In [Google Cloud](https://console.cloud.google.com/iam-admin/serviceaccounts), create a service account.
2. Open its **Manage keys**, create a **JSON** key and save the file outside the project.
3. Turn on the [Google Play Android Developer API](https://console.cloud.google.com/apis/library/androidpublisher.googleapis.com) in the same Google Cloud project.
4. In Play Console, open [Users and permissions](https://play.google.com/console/users-and-permissions) and invite the service account's email. Give it the Eki app only, with **View app information**, **Release to production**, **Release apps to testing tracks** and **Manage testing tracks**.
5. On [expo.dev](https://expo.dev), open the Eki project, then **Credentials**, **Android**, `com.ekiapp.mobile`. Under **Google service account key for Expo Submit**, add the JSON file.

### 4. Let Expo send to Apple

```powershell
eas credentials --platform ios
```

1. Choose the `production` profile and sign in with the Apple Developer account. It must be an Account Holder or Admin.
2. Choose **App Store Connect: Manage your API Key**.
3. Choose **Set up your project to use an API Key for EAS Submit**.

Apple also refuses uploads while an agreement is waiting. The Account Holder accepts it in App Store Connect, under **Business**.

## Each release

1. Set the new numbers. Add `--native` if a phone package was added, removed or updated.

   ```powershell
   npm run release:next -- 1.7.1
   ```

2. Commit, merge to `main`, and work from a clean `main`.
3. Start the release. The Android app goes to your Google Play testers.

   ```powershell
   eas workflow:run .eas/workflows/store-release.yml -F android_to=testers
   ```

   With `android_to=everyone` it goes to the public instead, after someone presses **Approve** on expo.dev.

4. Test both apps: TestFlight on iPhone, internal testing on Android.
5. Publish:
   - **Apple:** in App Store Connect, create the version, choose the build and press **Submit for Review**. Expo can't press this one.
   - **Google:** in Play Console, open **Internal testing** and press **Promote release**, **Production**.

Apple and Google each review the app before the public gets it.

## What needs a store release

| Change | How it reaches phones |
|---|---|
| Something Admin turns on or off | At once, no release |
| Screens, text and logic | Over-the-air update, no store review |
| A new phone package, permission, icon or app name | Store release |

## For 1.7.0

- It is the first version with ticket scanning and Tap to Pay, so it starts a new runtime. Phones on 1.6.1 or older get no more over-the-air updates until they update from the store.
- It can ask for location and Bluetooth, for card payments only. Update **App Privacy** in App Store Connect and **Data safety** in Play Console before sending it to review.

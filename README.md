# CTV Plus (Android TV)

The CTV Plus TV app, built with React Native and running on Android TV only.

- `npm start`: Metro dev server
- `npm run android`: debug build on a connected TV or emulator
- Release: `cd android && ./gradlew assembleRelease`; the APK lands in `android/app/build/outputs/apk/release/`

App screens live in `src/screens`, shared components in `src/components`.

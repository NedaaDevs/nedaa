# Nedaa

## Prerequisites

Before running the project, make sure you have the following installed:

- [Bun](https://bun.sh/) (version 1.2.14 — see `.bun-version`)
- [Node.js](https://nodejs.org/) (version 22)
- [Expo CLI](https://docs.expo.dev/get-started/installation/)
- [Xcode](https://developer.apple.com/xcode/) (for iOS development)
- [Android Studio](https://developer.android.com/studio) (for Android development)
- [Act](https://github.com/nektos/act) (for local CI testing)

## Code Quality Tools

This project uses several tools to maintain code quality:

- **Lefthook**: Runs git hooks from `lefthook.yml`: format and lint staged files on commit, and the CI static checks (format, lint, typecheck) on push
- **ESLint**: Checks code for potential errors and enforces coding standards
- **Prettier**: Automatically formats code for consistency
- **Act**: Test GitHub Actions workflows locally

The pre-commit hook will automatically:

1. Run ESLint to check code quality
2. Run Prettier to format staged files
3. Prevent commits if there are any linting errors

## Installation

1. Clone the repository:

```bash
git clone https://github.com/nedaa-app/nedaa
cd nedaa
```

2. Install dependencies using Bun:

```bash
bun install
```

Use bun for every install and script. Never `npm`, `npx` or `yarn`: see [CONTRIBUTING](../.github/CONTRIBUTING.md#setup).

3. Install Act for local CI testing:

```bash
# macOS with Homebrew
brew install act

# Or with Bun globally
bun add -g @nektos/act
```

## Running the App

### For iOS (Mac is required)

1. Make sure you have Xcode installed and set up properly
2. Install iOS Simulator (through Xcode)
3. Run the following command:

```bash
bun run ios
```

### For Android

1. Make sure you have Android Studio installed
2. Set up an Android Virtual Device (AVD) through Android Studio
3. Run the following command:

```bash
bun run android
```

### Development Mode

To start the metro server:

```bash
bun start
```

This will start the Expo development server, and you can choose to run on either iOS or Android from the Expo Developer Tools.

## Release APKs

Each app version gets one GitHub Release with one tag. [`release-apk.yml`](../.github/workflows/release-apk.yml) builds the files and fills a draft; a person publishes it.

| File                         | For                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| `nedaa-<version>-google.apk` | Phones with Google Play services (`gms`). Most phones need this one.                     |
| `nedaa-<version>-huawei.apk` | Huawei phones without Google services (`hms`).                                           |
| `nedaa-<version>-foss.apk`   | No Google or Huawei libraries (`foss`). The only one that checks for updates in the app. |
| `checksums.txt`              | The SHA-256 of the three APKs.                                                           |

The three APKs carry the EAS keystore's certificate, so one installs over another. Google Play signs its installs with its own app signing key, so a Play install and one of these APKs do not install over each other.

Before the first run, set up in the repository's settings:

- the environment `release`, with a required reviewer. GitHub creates a missing environment without one;
- its secrets `EXPO_TOKEN` and `AGCONNECT_SERVICES_JSON` (the file's content). The Expo token must be able to read the Android signing credentials;
- the repository variable `RELEASE_CERT_SHA256`: the SHA-256 fingerprint of the certificate EAS signs with. Play Console lists it as the upload key, not as the app signing key.

To make a release:

1. Push the tag `v<version>`. It must equal `expo.version` in `app.json`, such as `v3.0.0`.
2. Run **Release APK** from the Actions tab, on `master`, with that tag.
3. Check the tag's commit, then approve the `release` environment. The three builds start.
4. Open the draft linked in the run's summary. Write what changed, and check the four files.
5. Publish the draft. The workflow never does. Do not publish while a run for that tag is active.

For a test run, tick `prerelease`. The app's update check ignores drafts and prereleases.

The run stops, and no complete draft appears, when:

- the tag is not `vX.Y.Z`, is not in the repository, differs from `app.json`, or is already published;
- a build fails, the foss APK holds a Google or Huawei library, or the huawei APK holds a Google one;
- an APK is missing, is not signed with the release certificate, or has another package or version;
- the three version codes differ. EAS supplies the code, so a store build started during the run can change it. Re-run all jobs;
- the files read back from the draft differ from the ones that were checked.

A failed job can be re-run while the tag stays on the same commit. Running the workflow again for a tag that still has a draft keeps the draft's notes, replaces its files and sets its prerelease mark from the input.

The workflow file and the checks in `scripts/ci/` come from `master`; the build and the foss and huawei library checks come from the tag. The tag must therefore contain the `production-apk`, `production-hms-apk` and `production-foss-apk` profiles in `eas.json`, `scripts/verify-foss-build.ts`, and a `scripts/verify-hms-build.ts` that reads an APK. The draft's notes start from [`release-notes-template.md`](../.github/release-notes-template.md).

## Local CI Testing

Test GitHub Actions workflows locally using Act:

### Code Quality Checks

```bash
# Test code quality workflow
act -j quality-checks

# Test with specific triggers
act pull_request -j quality-checks
act push -j quality-checks

# Test with reusable containers (faster)
act -j quality-checks --reuse
```

### Workflow Validation

```bash
# List available workflows
act -l

# Dry run (validate without execution)
act -n -j quality-checks

# Verbose output for debugging
act -j quality-checks -v
```

## Troubleshooting

### Common Issues

1. **Pod installation fails (iOS)**

   ```bash
   cd ios
   pod install
   ```

2. **Android build fails**
   - Clean the Android build:

   ```bash
   cd android
   ./gradlew clean
   ```

3. **Metro bundler issues**
   - Clear Metro bundler cache:

   ```bash
   bun start --clear
   ```

4. **Act Docker issues**
   - Clean up Docker containers:

   ```bash
   docker system prune -f
   ```

   - Check Docker is running and accessible

## Scripts

Available scripts in package.json:

- `bun start`: Start the Expo development server
- `bun run android`: Run on Android
- `bun run ios`: Run on iOS
- `bun run lint`: Run ESLint checks
- `bun run format`: Format code with Prettier

Note: You can add `--no-build-cache` flag to any run command to execute without using the build cache, e.g.:

```bash
bun run ios --no-build-cache
```

## Additional Resources

- [Expo Documentation](https://docs.expo.dev/)
- [React Native Documentation](https://reactnative.dev/docs/getting-started)
- [Bun Documentation](https://bun.sh/docs)
- [Zustand Documentation](https://github.com/pmndrs/zustand)
- [react-i18next Documentation](https://react.i18next.com/)
- [Act Documentation](https://github.com/nektos/act)

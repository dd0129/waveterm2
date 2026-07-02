# Building for release

This repository does not include GitHub release or deployment workflows by default.
Build artifacts are produced locally and publishing targets must be configured
explicitly by the person or CI system doing the release.

## Local packaging

Install dependencies, then run the package task from the repository root:

```bash
npm ci
task package -- <electron-builder-args>
```

The generated artifacts are written to `make/`, which is ignored by Git.

## Publishing artifacts

The artifact helper tasks are intentionally inert unless their destinations are
provided at invocation time:

```bash
task artifacts:upload ARTIFACTS_BUCKET=<bucket/path>
task artifacts:download:<version> ARTIFACTS_BUCKET=<bucket/path>
task artifacts:publish:<version> ARTIFACTS_BUCKET=<bucket/path> RELEASES_BUCKET=<bucket/path>
task artifacts:winget:publish:<version> RELEASES_BUCKET=<host/path> WINGET_PACKAGE=<package-id> GITHUB_TOKEN=<token>
```

Configure credentials through the environment or your CI secret store. Do not
commit bucket names, signing credentials, package-manager tokens, or release
service accounts to the repository.

## Automatic updates

Electron auto-update publishing is disabled unless `WAVETERM_UPDATE_FEED_URL` is
set. Set that variable only when building a release that should point to your own
update feed.

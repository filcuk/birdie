---
name: release
description: Release a new version of Birdie (bump the patch, minor or major version). Use when the user asks to release, bump the version, cut a release or update the version shown in the app.
---

# Release

The version stamped beside the title in the app is the **latest git tag** (`scripts/app-version.mjs`). A release is one `chore(release): vX.Y.Z` commit that raises `package.json` and `package-lock.json`, with an annotated tag `vX.Y.Z` on it. Pushing the tag publishes to GitHub Pages (`.github/workflows/deploy.yml`). There are no GitHub Releases.

"Bump the patch" (or minor or major) means make this release commit and tag, not just a tag.

## Steps

1. Check the state. Stop and tell the user if any of these fail:
   - on `main`, with nothing uncommitted (`git status --short`);
   - `npm run check`, `npm test` and `npm run build` pass.
2. Work out the new version from the **latest tag** (`git describe --tags --abbrev=0`), not from `package.json`. They may differ, because older releases were tagged by hand. Raise the requested part: patch `1.1.3` → `1.1.4`, minor → `1.2.0`, major → `2.0.0`.
3. Release with the explicit version, so a stale `package.json` cannot give a wrong number:

   ```sh
   npm version <X.Y.Z> -m "chore(release): v%s"
   ```

   This commits `package.json` and `package-lock.json` and creates the annotated tag. Never create the tag with `git tag` alone.
4. Report the commit and tag. **Do not push.** Pushing publishes the site, so ask first, naming the tag:

   ```sh
   git push --follow-tags origin main
   ```

5. After a push, the Deploy workflow can be watched with `gh run list --workflow deploy.yml --limit 1` (read only).

## Fixing a mistake

A tag that has not been pushed can be removed with `git tag -d vX.Y.Z`, and an unpushed release commit with `git reset --hard HEAD~1`, after confirming with the user. Never move or delete a tag that is already on `origin`; release the next patch instead.

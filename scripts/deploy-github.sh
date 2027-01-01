#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${1:-}"
if [[ -z "$REPO_URL" ]]; then
  echo "Usage: $0 <github-repo-url>"
  exit 1
fi

echo "==> Running verification and build..."
npm run verify
npm run build

if [[ ! -d ".git" ]]; then
  echo "==> Initializing git repository..."
  git init
  git branch -M main
fi

git add -A
if ! git diff --cached --quiet; then
  git commit -m "chore: prepare VeriSlim release"
fi

if git remote | grep -q "^origin$"; then
  git remote set-url origin "$REPO_URL"
else
  git remote add origin "$REPO_URL"
fi

# Read the current version straight from package.json so the tag always
# matches what npm publish will use (bump "version" there, never here).
VERSION="$(node -p "require('./package.json').version")"
if [[ -z "$VERSION" ]]; then
  echo "ERROR: could not read version from package.json"
  exit 1
fi

echo "==> Pushing main and v$VERSION tag..."
git push -u origin main

TAG="v$VERSION"
if ! git tag -l "$TAG" | grep -q "$TAG"; then
  git tag -a "$TAG" -m "VeriSlim v$VERSION"
fi
git push origin "$TAG"

if command -v gh >/dev/null 2>&1; then
  echo "==> Publishing GitHub Release via gh..."
  NOTES="RELEASE_NOTES_$TAG.md"
  if [[ ! -f "$NOTES" ]]; then
    NOTES="RELEASE_NOTES_v1.0.0.md"
  fi
  gh release create "$TAG" --title "VeriSlim v$VERSION" --notes-file "$NOTES"
else
  echo "gh CLI not found; skipping GitHub Release creation."
fi

echo "==> Deployment complete!"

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
  git commit -m "chore: release VeriSlim v1.0.0"
fi

if git remote | grep -q "^origin$"; then
  git remote set-url origin "$REPO_URL"
else
  git remote add origin "$REPO_URL"
fi

echo "==> Pushing main and v1.0.0 tag..."
git push -u origin main

if ! git tag -l "v1.0.0" | grep -q "v1.0.0"; then
  git tag -a "v1.0.0" -m "VeriSlim v1.0.0"
fi
git push origin "v1.0.0"

if command -v gh >/dev/null 2>&1; then
  echo "==> Publishing GitHub Release via gh..."
  gh release create "v1.0.0" --title "VeriSlim v1.0.0" --notes-file "RELEASE_NOTES_v1.0.0.md"
else
  echo "gh CLI not found; skipping GitHub Release creation."
fi

echo "==> Deployment complete!"

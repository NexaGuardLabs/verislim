param(
  [Parameter(Mandatory = $true)]
  [string]$RepoUrl
)

$ErrorActionPreference = "Stop"

Write-Host "==> Running verification and build..." -ForegroundColor Cyan
npm run verify
if ($LASTEXITCODE -ne 0) { throw "Verification failed." }

npm run build
if ($LASTEXITCODE -ne 0) { throw "Build failed." }

if (-not (Test-Path ".git")) {
  Write-Host "==> Initializing git repository..." -ForegroundColor Cyan
  git init
  git branch -M main
}

git add -A
$status = git status --porcelain
if ($status) {
  git commit -m "chore: release VeriSlim v1.0.0"
}

$remotes = git remote
if ($remotes -contains "origin") {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}

Write-Host "==> Pushing main and v1.0.0 tag..." -ForegroundColor Cyan
git push -u origin main

$existingTag = git tag -l "v1.0.0"
if (-not $existingTag) {
  git tag -a "v1.0.0" -m "VeriSlim v1.0.0"
}
git push origin "v1.0.0"

if (Get-Command gh -ErrorAction SilentlyContinue) {
  Write-Host "==> Publishing GitHub Release via gh..." -ForegroundColor Cyan
  gh release create "v1.0.0" --title "VeriSlim v1.0.0" --notes-file "RELEASE_NOTES_v1.0.0.md"
} else {
  Write-Host "gh CLI not found; skipping GitHub Release creation." -ForegroundColor Yellow
}

Write-Host "==> Deployment complete!" -ForegroundColor Green

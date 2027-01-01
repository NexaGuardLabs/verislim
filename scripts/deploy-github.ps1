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
  git commit -m "chore: prepare VeriSlim release"
}

$remotes = git remote
if ($remotes -contains "origin") {
  git remote set-url origin $RepoUrl
} else {
  git remote add origin $RepoUrl
}

# Read the current version straight from package.json so the tag always
# matches what npm publish will use (bump "version" there, never here).
$version = (Get-Content "package.json" -Raw | ConvertFrom-Json).version
if ([string]::IsNullOrWhiteSpace($version)) { throw "Could not read version from package.json" }

Write-Host "==> Pushing main and v$version tag..." -ForegroundColor Cyan
git push -u origin main

$tagName = "v$version"
$existingTag = git tag -l $tagName
if (-not $existingTag) {
  git tag -a $tagName -m "VeriSlim v$version"
}
git push origin $tagName

if (Get-Command gh -ErrorAction SilentlyContinue) {
  Write-Host "==> Publishing GitHub Release via gh..." -ForegroundColor Cyan
  $notesFile = "RELEASE_NOTES_v$version.md"
  if (-not (Test-Path $notesFile)) { $notesFile = "RELEASE_NOTES_v1.0.0.md" }
  gh release create $tagName --title "VeriSlim v$version" --notes-file $notesFile
} else {
  Write-Host "gh CLI not found; skipping GitHub Release creation." -ForegroundColor Yellow
}

Write-Host "==> Deployment complete!" -ForegroundColor Green

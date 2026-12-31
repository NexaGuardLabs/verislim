# Contributing to VeriSlim

Thank you for contributing to **VeriSlim**!

## Development Workflow

1. **Fork & Clone**
   ```bash
   git clone https://github.com/<your-username>/verislim.git
   cd verislim
   npm install
   ```
2. **Create a Feature Branch**
   ```bash
   git checkout -b feat/your-change
   ```
3. **Verify Before Opening a PR**
   Run the full typecheck, test suite, and build locally:
   ```bash
   npm run verify
   npm run build
   ```
   All tests and typechecks must pass with zero skipped assertions.
4. **Open a Pull Request**
   - Keep PRs focused and small.
   - Include unit/regression tests for new behavior or bugfixes.
   - Reference any related issue (e.g., `Closes #1`).

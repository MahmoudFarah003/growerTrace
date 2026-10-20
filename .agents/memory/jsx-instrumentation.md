---
name: JSX instrumentation
description: Preview transform incompatibility with generic JSX components
---
The preview instrumentation may insert attributes before explicit generic arguments in JSX, producing invalid syntax even when TypeScript passes.

**Why:** This occurred with a generic resource component during the initial dashboard build.

**How to apply:** Prefer inferred types at JSX call sites where props carry the generic type. If type checking passes but the preview reports an unexpected token at a generic tag, inspect the transformed error before changing the type model.

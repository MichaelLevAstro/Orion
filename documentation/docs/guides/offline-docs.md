---
title: Offline / Air-gapped Docs
sidebar_position: 95
sidebar_label: Offline Docs
---

# Offline / Air-gapped Docs

The `orion-doc-guide` skill reads official orion documentation before answering
orion-specific questions. By default it reads from `https://orion-docs.ai`. In
an offline or air-gapped environment, point orion at a **local copy** instead by
setting `ORION_DOCS_ROOT`.

- If `ORION_DOCS_ROOT` is set (in `config.yaml` or the environment), orion uses
  it as the docs root — either a local filesystem path or an HTTP(S) URL.
- If it is not set, orion falls back to `https://orion-docs.ai`.

When the root is a local path, orion reads the docs with its file tools; no
network access is required.

## Docs layout

A docs root contains a docs map and a `docs/` tree:

```
<docs-root>/
├── orion-docs-map.md
└── docs/
    ├── getting-started/...
    └── guides/...
```

`orion-docs-map.md` is the index the skill searches first; every page it reads
is referenced by a path listed there.

## Building a local docs root

Build the docs from an orion checkout using the same version as your orion
binary, so the docs match the runtime. The standard documentation build already
produces everything orion needs — a `orion-docs-map.md` index and a `docs/` tree
of markdown files — so no custom tooling is required:

```bash
git checkout v1.41.0   # match your orion binary version
cd documentation
npm run build
```

This writes the docs root to `documentation/build/`, containing:

```
build/
├── orion-docs-map.md
└── docs/
    ├── getting-started/...
    └── guides/...
```

`npm run build` requires registry access, so run it in an online environment.
Then copy the resulting `build/` directory to your air-gapped target location
(for example `/opt/orion-docs`) and point `ORION_DOCS_ROOT` at it.

## Configuring orion

Set `ORION_DOCS_ROOT` in `config.yaml`:

```yaml
ORION_DOCS_ROOT: "/opt/orion-docs"
```

Or via the environment:

```bash
export ORION_DOCS_ROOT=/opt/orion-docs
```

For a managed distribution, bake the docs tree into your image and set
`ORION_DOCS_ROOT` in the shipped `config.yaml` or launcher environment.

## Notes

- Documentation links in orion's answers always render as canonical
  `https://orion-docs.ai/...` URLs, even when read locally or from a mirror.
- A custom HTTP(S) mirror also works: set `ORION_DOCS_ROOT` to its root URL.
- For MCP extension runtime issues offline, see
  [Airgapped/Offline Environment Issues](/docs/troubleshooting/known-issues#airgappedoffline-environment-issues).

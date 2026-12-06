# json-render source build

The two tarballs in this directory were built from the official
`vercel-labs/json-render` repository at commit:

`3ad381881194e7011ad3ccd6d668033495a06c29`

Both packages report version `0.21.0` and were built together so the
experimental Jev composer in `@json-render/core` stays aligned with the React
renderer. The revision is pinned because `experimental_composeSpec` and
`experimental_createEvaluator` were not published at the time this project was
implemented.

## Rebuild procedure

Use a clean temp directory and rebuild both tarballs from the same commit:

```bash
git clone https://github.com/vercel-labs/json-render.git
cd json-render
git checkout 3ad381881194e7011ad3ccd6d668033495a06c29
pnpm install
pnpm -r build
cd packages/core && pnpm pack --pack-destination ../../dist
cd ../react && pnpm pack --pack-destination ../../dist
```

Expected artifacts:

- `json-render-core-0.21.0-3ad38188.tgz`
- `json-render-react-0.21.0-3ad38188.tgz`

Copy them into `vendor/`, keep `package.json` on `file:vendor/...` paths, then
run `pnpm install` and verify:

```bash
pnpm test
pnpm lint
pnpm build
```

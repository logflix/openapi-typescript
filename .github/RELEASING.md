# Releasing the Logflix packages

Changesets opens a release PR with the versions and changelogs. Merge it after
the required checks pass. The repository must allow GitHub Actions to create pull
requests for the Changesets workflow.

For each package, configure a GitHub Actions trusted publisher on npm for
`logflix/openapi-typescript`, workflow `stage-npm.yml`, with only
`npm stage publish` allowed. For a new name, bootstrap the first release from an authenticated maintainer
session. Build and use `pnpm pack` to resolve workspace dependencies, then run
`npm stage publish <tarball> --access public` and approve it with 2FA. Set up
the trusted publisher shortly before the next release. npm gives new trust
configurations two days to validate.

Run **Stage npm package** from `main` for each changed version. Approve staged
versions on npm with 2FA. If fetch needs a new helpers version, approve helpers
first. Then install the approved versions into a clean project and run the
`openapi-typescript` CLI and typecheck a client.

- [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

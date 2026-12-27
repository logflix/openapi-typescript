# Releasing the Logflix packages

Changesets opens a release PR with the versions and changelogs. Merge it after
the required checks pass. The repository must allow GitHub Actions to create pull
requests for the Changesets workflow.

Every release runs in GitHub Actions with provenance. A trusted publisher can only
be added to a package that exists, so the first release of a new name uses a token:

1. On npm, create a granular access token with **Read and write (stage only)**
   access to the `@logflix` scope, without bypassing 2FA, and with a short expiry.
2. Save it as the `NPM_TOKEN` Actions secret of this repository.
3. Stage and approve the packages as described below.
4. Delete the secret and revoke the token.

Shortly before the next release, configure a GitHub Actions trusted publisher on
npm for each package: repository `logflix/openapi-typescript`, workflow
`stage-npm.yml`, with only `npm stage publish` allowed. npm gives new trust
configurations two days to validate. The workflow prefers the trusted publisher
over the token.

Run **Stage npm package** from `main` for each changed version. Approve staged
versions on npm with 2FA. If fetch needs a new helpers version, approve helpers
first. Then install the approved versions into a clean project and run the
`openapi-typescript` CLI and typecheck a client.

- [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
- [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

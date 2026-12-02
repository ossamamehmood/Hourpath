# Security policy

HourPath holds people's working hours, rates and client data, so we take reports seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately instead:

1. Go to the [Security tab](https://github.com/ossamamehmood/Hourpath/security/advisories/new) and choose **Report a vulnerability**.
2. Describe what you found, how to reproduce it, and what an attacker could do with it.

You'll get a reply within a few days. Once a fix ships, we're happy to credit you in the advisory if you'd like.

## Scope

In scope: the app at https://hourpath.vercel.app and the code in this repository.

Out of scope: denial-of-service and volume testing, social engineering, and findings in third-party services (Vercel, Neon, Resend) themselves.

Please test only with accounts and workspaces you created, and don't access or change other people's data.

## How HourPath is protected

A summary is in the [README](README.md#security), and the full threat model, controls and their tests are in [docs/SECURITY.md](docs/SECURITY.md).

# Security policy

## Reporting a vulnerability

Do not put the details of a vulnerability in a public issue, pull request or discussion.

Open an issue titled "Security contact request" that says only that you have something to report
privately, without the details. The maintainer will reply with a private channel. GitHub's private
vulnerability reporting is not enabled for this repository yet.

Please include, once you have the private channel:

- the version and channel (`syntra --version`) and your operating system;
- what an attacker can do, and what they need first (for example, a malicious file in the project);
- the steps or a minimal project that shows it.

## Supported versions

Fixes go into the next release of `create-syntra`. The release notes of 2.0.0 state that 1.x gets
security fixes until 2027-05-25 (OQ-08 in
[docs/v2/10](docs/v2/10-architecture-decisions.md#5-open-questions)). No support window has been
published for 2.x versions older than the latest one. Prerelease versions (`-preview.N`, `-beta.N`)
have no support window: fixes go into the next prerelease or the stable release.

## Scope

In scope: the `create-syntra` package, the files it installs into a project (rules, skills, agent
definitions, the policy hook and its `policies.json`), the installer and rollback, the quality and
release gates, and runtime isolation (`run deliver --isolation restricted`).

Read these first. They say what each part does not protect against, so a report about a limit they
already state is not a vulnerability by itself:

- [Threat model](docs/security/THREAT-MODEL.md): the whole product, with the status and evidence of
  each control, and [Privacy](docs/security/PRIVACY.md): what is stored and when the network is used.
- [Runtime threat model](docs/v2/11-runtime-threat-model.md): what the policy hook, run integrity and
  the OS sandbox cover, and the residual risks.
- [Runtime isolation guide](docs/guides/runtime-isolation.md): the platform support and known limits.
- [Isolation security report](docs/v2/12-runtime-isolation-security-report.md): what was tested and
  how.

The policy hook is a guard rail, not a security boundary: it checks the commands and file edits an
agent makes through the host's tools. A program the agent runs under your account is outside it unless
you use runtime isolation.

Out of scope: vulnerabilities in Claude Code, Codex or other host tools (report them to their
vendors), and in the dependencies of projects created from the templates.

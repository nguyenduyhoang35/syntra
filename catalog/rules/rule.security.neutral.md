# Security Rules

## CRITICAL — Never Violate These

- **Never** hardcode secrets, API keys, passwords or tokens in source code
- **Never** commit `.env` files or other files with secrets to version control
- **Never** log sensitive data (passwords, tokens, personal data)
- **Never** evaluate or execute code built from user input
- **Always** validate and sanitize all user input

## Secrets and Configuration
- Read secrets from the environment or the platform's secret store, never from committed files.
- Keep an example configuration with placeholder values; never real ones.

## Input Validation
- Validate every request at the boundary: types, lengths, ranges, allowed values.
- Encode output for its context (HTML, attribute, URL, SQL identifier) to prevent injection and XSS.

## Authentication
- Use the project's identity provider or framework; do not write your own token or password handling.
- Short-lived access tokens, rotated refresh tokens, passwords hashed with a slow adaptive algorithm.
- Limit login and token endpoints against brute force.

## Authorization
- Check permission on every protected operation on the server, never only in the UI.
- Check ownership or scope of the **record**, not only the role: a user who may read records must still
  be limited to the records of their own organization or scope (IDOR/BOLA).
- Apply the same scope rules in hand-written or native queries that automatic ORM filters do not cover.

## HTTP Security
- Set security headers (content security policy, frame options, HSTS) at the framework or gateway.
- Configure CORS with an explicit list of origins.
- Rate-limit public endpoints.

## SQL Injection Prevention
- Bind every value; never concatenate user input into SQL.
- When an identifier (column, sort field) must vary, choose it from a fixed list in code.

## Dependency Security
- Audit dependencies with the ecosystem's tool on every change and fix high and critical findings.
- Pin versions with the lock file the build tool provides.

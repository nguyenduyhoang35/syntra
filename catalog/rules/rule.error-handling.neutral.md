# Error Handling

## Core Principles
- **Never swallow errors silently**: handle them, or log them with context and rethrow.
- Handle errors in one central place per entry point (HTTP handler, job runner, message consumer).
- Return consistent error responses: the same shape, a stable error code, a message for people.
- Distinguish operational errors (expected: not found, forbidden, invalid input, a remote service
  down) from programmer errors (bugs). Operational errors get a clear response; bugs get logged with
  the stack and a generic response.

## Error Types
- Use the project's existing application error type (or exception hierarchy) with a status and a code;
  do not invent a second one.
- Throw specific errors at the point where the cause is known (`not found`, `access denied`,
  `validation failed`), not generic ones that the handler must guess at.
- Keep the original cause attached when wrapping an error.

## Central Handler
- Map application errors to their status and code; map everything else to a generic internal error.
- Log every error once, with the request or correlation id, not at every layer it passes through.
- Never expose stack traces, SQL, class names or internal paths in a response.

## Validation Errors
- Validate input at the boundary (controller, handler) with the framework's validation support.
- Return all field problems at once, with the field name and a message the user can act on.

## Errors in Background Work
- A job or consumer that fails must record the failure where someone will see it, and either retry with
  a limit and backoff or move the item aside; never loop forever on the same item.
- A batch that stops halfway reports which part succeeded.

## Messages to Users
- Say what happened, why (when it is safe to say), and what the user can do next.
- An access error names the missing permission or scope, not just "forbidden".

# Testing Standards

Use the project's own test framework, layout and commands; where it has none, use these.

## Testing Pyramid
```
         [End-to-end tests]   ← Few, slow, catch integration issues
       [Integration tests]    ← Some, test components working together
     [Unit tests]             ← Many, fast, test isolated logic
```

## Requirements
- Unit test coverage: **minimum 80%** of changed code, unless the project sets another threshold.
- All new features have tests.
- All bug fixes have a regression test that fails before the fix and passes after it.
- Tests run in CI before any merge.

## Layout
- Put tests where the project's build tool expects them (for example next to the source, or in a separate test
  source tree), and name them the way existing tests are named.
- Shared fixtures and fakes live in one place, not copied into each test.

## Writing Tests
- One behaviour per test; the name says the behaviour and the condition.
- Arrange, act, assert: build the input, call the code once, check the outcome.
- Test through public behaviour, not private details; mock only what crosses a boundary
  (database, network, clock, file system).
- Tests are deterministic: no dependence on wall-clock time, ordering, shared state or the network.
- Assert on the specific result, not merely that no error occurred.

## Integration Tests
- Exercise the real wiring (routes, persistence, serialization) with test data the test creates and removes.
- Cover the error paths that matter: not found, forbidden, invalid input.

## Running
- Use the project's build tool to run all tests, a single test class or file, and coverage.
- A test that cannot run is reported as not run, never as passed.

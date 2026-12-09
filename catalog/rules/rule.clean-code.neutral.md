# Clean Code

Follow the naming, formatting and comment conventions the project already uses; where it has none, use these.

## Names
- Meaningful, pronounceable names; the same word for the same concept across the code base.
- Searchable names: no magic numbers or strings; give them a named constant.
- Explanatory variables for intermediate results instead of nested expressions.
- No single-letter names outside short loops; no redundant context (`Car.carMake` → `Car.make`).

## Functions
- A function does one thing, at one level of abstraction, and its name says what that is.
- Few parameters; group related ones into a parameter object or value type.
- No flag parameters that switch behaviour: write two functions.
- No hidden side effects: do not mutate arguments or global state unless the name says so.
- Prefer guard clauses and positive conditions to deep nesting and double negatives.
- Extract a complex condition into a well-named function.
- Remove duplicate logic by extracting it, once the second real use exists.

## Types and Classes
- One responsibility per class or module; prefer composition to inheritance.
- Depend on interfaces or abstractions at module boundaries, and pass dependencies in.
- Keep classes and files small enough to read in one sitting; split when they are not.

## SOLID
| Principle | Rule |
|-----------|------|
| **S**: Single Responsibility | One class, one reason to change |
| **O**: Open/Closed | Extend behaviour without editing stable code |
| **L**: Liskov Substitution | A subtype must work wherever its base type does |
| **I**: Interface Segregation | Clients do not depend on methods they do not use |
| **D**: Dependency Inversion | Depend on abstractions, not concrete implementations |

## Concurrency
- Use the language's structured concurrency or asynchronous model consistently; do not mix styles in one flow.
- Every asynchronous failure is handled or propagated, never dropped.

## Comments
- Comment why, not what; the code says what.
- No commented-out code, no journal comments (version control keeps history), no positional markers.

## Dead Code
- Delete unused code, parameters and configuration when you find them.

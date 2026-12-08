# Database Rules

These rules hold for any database and data-access layer. Follow the patterns the project already uses
(its ORM, repositories or query builder) before introducing a new one.

## General Rules
- Keep data access in the data layer (repositories, DAOs); business logic calls it, never builds SQL.
- Bind every value from a request. Never concatenate user input into SQL.
- Group the writes of one business operation in one transaction.
- Handle database errors where you can act on them; never swallow them silently.

## Connection Management
- Use the connection pool the framework provides; never open a connection per request.
- Set statement and lock timeouts so a slow query fails instead of hanging the request.

## Query Practices
- Select only the columns you need.
- Paginate lists in the database, with a stable order.
- No queries inside a loop over rows (see the SQL patterns rule).

## Migrations
- Change the schema only through versioned migration scripts reviewed like code.
- Never edit a migration that has already run in a shared environment; add a new one.
- Know how a migration is applied in each environment before you merge it. Some environments apply
  DDL by hand after review.

## Shared Environments
- Do not write to a shared database (staging, test, production) from a development session.
- Do not create indexes, gather statistics or change configuration on a shared database yourself;
  propose it to the database administrator.

## Naming
- Follow the naming the existing schema uses (case, singular or plural, prefixes) rather than a new
  convention.

## Security
- Never log query results that contain personal data, passwords or tokens.
- Apply the project's row-level access rules in every query that reads protected data, including
  native or hand-written SQL that the ORM's automatic filters do not cover.

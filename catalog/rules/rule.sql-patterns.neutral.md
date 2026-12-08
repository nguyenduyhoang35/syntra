# SQL Patterns

These rules hold for any relational database and any data-access layer (ORM, query builder or plain
SQL). Syntax differs between databases: check the project's own dialect, driver and existing queries
before you copy an example.

## Query Optimization

- Index the columns used in `WHERE`, `JOIN` and `ORDER BY`. Put the most selective column first in a
  composite index, and match the column order the queries use.
- Select only the columns you need. A list screen rarely needs the whole row.
- Read the execution plan of a slow query before you change it. Guessing the cause from the code is
  usually wrong.
- Measure on data of production size. A query that is fast on a small development database proves
  nothing about a table with millions of rows.

```sql
-- Composite index for a frequent filter + sort
CREATE INDEX idx_orders_customer_created ON orders (customer_id, created_at);

-- Only the columns the screen shows
SELECT id, status, created_at FROM orders WHERE customer_id = :customerId;
```

## N+1 Query Prevention

The number of queries a request runs must not grow with the number of rows it returns.

- Never query inside a loop over rows. Collect the keys, run one query with `IN (...)`, put the result
  in a map, then fill the rows.
- Split long `IN` lists into batches. Databases cap the number of list items or bind variables per
  statement, and very long lists make the statement slow to parse.
- Write a single-row lookup as a call to the multi-row one, not the other way round.

## Pagination

- Paginate in the database, never by loading everything and slicing in memory.
- Give every list query a stable order: end the `ORDER BY` with a unique key (usually the id), or
  pages overlap and rows go missing.
- Keep the count query lean: drop joins that only add display columns, since they do not change the
  count. Use `COUNT(DISTINCT id)` when a join can multiply rows.
- For heavy lists, page in two steps: first select only the ids of the page (filter, sort, limit),
  then load the display columns for those ids.
- For very deep pages, prefer keyset (cursor) pagination over large offsets.

## Conditions

- Add optional filters only when they have a value. `(:x IS NULL OR column = :x)` makes many
  optimizers choose one plan for every value, which is often a bad one.
- Subqueries (`EXISTS`, `IN (SELECT ...)`) combined with `OR` are often evaluated once per row. Rewrite
  them as joins, `UNION`, or flags computed once and joined.
- Do not reference the same table twice for the same row when one join can serve both conditions.

## Transactions

- Group the statements of one business operation in one transaction; keep it short.
- Never call a remote service or wait for user input while holding a transaction open.
- Choose the isolation level deliberately when two requests can update the same rows; prefer an
  optimistic check (`UPDATE ... WHERE id = :id AND version = :version`) to long locks.
- Check how the driver commits: some commit on close, so an error path must roll back explicitly.

## Writes in Bulk

- Insert, update and delete many rows with batch statements, not one statement per row in a loop.
- A bulk job must report which part succeeded when it stops halfway.

## Schema Design

- Every table has a primary key; foreign keys are indexed.
- Store dates and times with their time zone, or in one agreed zone.
- Prefer relations to JSON columns when you need to filter or join on the data.
- Soft delete (`deleted_at` or a flag) must be applied by every query; put it in the join condition
  of an outer join, or the outer join turns into an inner one.

## Anti-Patterns to Avoid

- `SELECT *` in application code.
- Queries without a limit on tables that grow.
- `LIKE '%text'` on a large table without a suitable text index.
- Building SQL by concatenating user input. Bind values; when an identifier must vary, pick it from a
  fixed list in code.
- Optimizer hints added to code to fix one slow run. Use them to diagnose, then fix the query or the
  statistics.

## Performance Checklist

- [ ] Queries per request are constant, not proportional to rows
- [ ] `IN` lists are batched below the database's limit
- [ ] Lists are paginated in the database with a stable order
- [ ] Count queries carry no display-only joins
- [ ] Optional filters are added only when set
- [ ] Measured on production-size data

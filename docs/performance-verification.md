# Performance regression checks

Run the [development checks](../README.md#development) first. The following
fixtures isolate the costs that are sensitive to dataset size.

| Area | Before | Verified behavior |
| --- | --- | --- |
| Directory listing | 18 SQL statements for four people | At most five statements per page, including the total. The test compares each result to the detail endpoint. |
| Directory sync | Read every profile and flush each new person individually | Only missing accounts and identities enter projection, in batches of 500. A second pass creates no people. |
| Resolution charts | 49,999 valid samples counted in a fixture with 50,001 valid rows and one invalid duration | All 50,001 valid samples contribute. SQL returns at most 100 groups and includes the total before the limit. |
| CSV export | One response chunk per row | Flush after 65,536 buffered characters and at end of file. The fixture round-trips multiline Unicode subjects. |
| Report UI | Static chart imports | The webpack loadable manifest lists the report charts separately. The local production build emitted 508,366 bytes of uncompressed JavaScript in two deferred files. |

These results measure query counts, row coverage and build output. They do not
predict network transfer sizes or production latency. Report values are ranked
before display rounding. Invalid durations are excluded from both the average
and the group count. The CSV export limit remains 50,000 tickets.

## Focused runs

From the repository root with the Python environment activated, run

```sh
APP_MODE=demo DATABASE_URL=sqlite:// PYTHONPATH=. python -m unittest discover -s tests -p test_directory_people.py
APP_MODE=demo DATABASE_URL=sqlite:// PYTHONPATH=. python -m unittest discover -s tests -p test_reports_api.py
(cd app/frontend-next && node --test tests/report-charts-render.test.js)
(cd freshworks-app && npm run fdk-unit-test)
```

For PostgreSQL, use a disposable database with pgvector and set
`DATABASE_URL` to its `postgresql+psycopg2` URL. The RAG integration fixture
deletes table contents. Keep it isolated from development and shared data.

```sh
export PYTHONPATH=. APP_MODE=demo TICKET_EMBEDDING_DIMENSIONS=3
alembic upgrade head
alembic check
TICKETY_REPORTING_PG_TESTS=true python -m unittest discover -s tests -p test_reporting_postgres.py
TICKETY_RAG_PGVECTOR_TESTS=true python -m unittest discover -s tests -p test_rag_v2_postgres.py
```

Revision `0046` preserves the person primary key and unique user ID while
removing redundant directory account indexing. SQLite rebuilds the account
table when the duplicate unique constraint exists. Follow the
[database migration procedure](database-migrations.md) before rollout.

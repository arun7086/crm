# API tests
Run against a fresh database (the tests create users and leads):
```bash
DATA_DIR=/tmp/crm-test PORT=3999 npm start &          # or with DATABASE_URL=postgres://.../test_db
node tests/api-core.test.js http://localhost:3999     # 44 checks
node tests/api-features.test.js http://localhost:3999 # 69 checks (use a second fresh database)
```
`api-features.test.js` starts a fake GetGabs server on port 3999, so run the CRM on another port (e.g. 3998) for it.

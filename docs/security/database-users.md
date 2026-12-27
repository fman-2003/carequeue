# Database users

CareQueue uses three MongoDB Atlas users. Each one can do only what its job needs, so a leaked password or a bug cannot drop data or change the database's shape.

| User | Used by | Can |
| --- | --- | --- |
| `carequeue-app` | The app on Vercel (Tunji included) | Read, add, change and delete documents. Nothing else. |
| `carequeue-indexes` | The `indexes` job in CI | Create and drop indexes and collections. Cannot read data. |
| Your own admin user | You, from your computer | Everything: `npm run seed` (test data only), `npm run help:index`, restores. Never put it in Vercel or GitHub. |

## 1. Make the two custom roles

Atlas: **Database & Network Access > Custom Roles > Add New Custom Role**. Set the database to the app's database name (the name in your `MONGODB_URI`), not "any database".

**`carequeueApp`**: actions `find`, `insert`, `update`, `remove`.

**`carequeueIndexes`**: actions `listCollections`, `listIndexes`, `createCollection`, `createIndex`, `dropIndex`, `collMod`.

If the CI job later fails with `not authorized ... to execute command`, the error names the missing action. Add only that action to `carequeueIndexes`. If you would rather not use a custom role there, the built-in `dbAdmin` role on that one database also works, but it can drop collections too.

## 2. Make the two users

**Database & Network Access > Database Users > Add New Database User**:
- Password authentication, and let Atlas make the password (copy it now, it is shown once).
- Under **Custom Roles**, pick the role from step 1.
- Under **Restrict Access to Specific Clusters**, pick only the CareQueue cluster.

## 3. Put the connection strings in place

Each connection string is the cluster address with that user's name and password, and the database name, for example `mongodb+srv://carequeue-app:<password>@<cluster>/<database>?retryWrites=true&w=majority`.

- **Vercel**: Project > Settings > Environment Variables, set `MONGODB_URI` to the `carequeue-app` string. Redeploy.
- **GitHub**: Settings > Environments > New environment `production`. Add the secret `MONGODB_URI_INDEXES` with the `carequeue-indexes` string. You can also add "Required reviewers" there, so each index change waits for your click.

## 4. Network access

GitHub's runners and Vercel's servers do not have fixed addresses. If your Atlas IP Access List already allows `0.0.0.0/0` for Vercel, the CI job works too, and the strong passwords and narrow roles above are what protect the data. Atlas logs every sign-in under **Project Activity Feed**.

## How the pieces fit

- In production the app never builds indexes or collections itself (`autoIndex` and `autoCreate` are off in `lib/db/index.ts`). The `indexes` job in `.github/workflows/ci.yml` runs `npm run db:indexes` after every push to main that passes all checks. Until the secret is set, that job fails with a message pointing here, and new indexes are not built.
- `npm run db:indexes` also drops indexes that no model has any more. That is on purpose: old indexes slow down writes.
- Atlas Search indexes (the help library's `help_search`) are not touched by that job. Make or change them with `npm run help:index` using your admin user.

## Later: a separate user for Tunji

Tunji's tools only read, plus write the audit log and its own chat, and its buttons call the normal API routes. A separate database user with no delete right would enforce that in the database too. It needs a second database connection for Tunji's code and for every service it calls. Do this when Tunji leaves the test phase.

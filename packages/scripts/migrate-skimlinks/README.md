# Migrate Skimlinks URLs

One-off script that rewrites Skimlinks URLs stored as `productMerchantUrl` to their retail URLs. It changes the key in the pricing table and the product article table. Prices are not changed.

Rows that are already retail URLs are left alone. Rows whose Skimlinks URL can't be unwrapped are left in place and listed in the report. Rows where the retail URL already exists are skipped and listed, not overwritten.

## Running

Run a dry run first. It reads both tables and reports what would change, but writes nothing:

```
npx tsx packages/scripts/migrate-skimlinks/migrate-skimlinks-urls.ts <STAGE> --dry-run
```

Then run it for real:

```
npx tsx packages/scripts/migrate-skimlinks/migrate-skimlinks-urls.ts <STAGE>
```

AWS credentials for the account must be available in the environment.

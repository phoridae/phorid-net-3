# Phase 2A media sanity collection

Import [phorid-media-phase-2a.postman_collection.json](../postman/phorid-media-phase-2a.postman_collection.json) into Postman. Use a local API running with the Phase 2A routes and a taxonomy database that already has the seven media tables. The [Media API contract](media-api.md) describes the expected responses.

## Run the collection

1. Under the collection's **Variables**, keep **baseUrl** set to **http://localhost:8080**, or set it to your local API origin. Set the local value of **adminToken** to a current Firebase ID token with the admin claim.
2. Optionally set **nonAdminToken** to a current Firebase ID token for a verified non-admin account to exercise the 403 response. All three negative requests use Postman's **No Auth** setting. The invalid-token and non-admin requests supply their own Authorization headers.
3. Optionally set **discoveryWorkspaceId** to an existing workspace ID to prioritize it during discovery. Full association coverage needs an existing voucher, a character with at least one state, and a saved description. The collection discovers these through read-only taxonomy requests. The taxon association uses a family name without requiring a local species ID.
4. Open the collection in **Run collection**, select **one iteration**, enable **Keep variable values**, and run all folders in order. Leave the runner going through **Cleanup** if assertions fail. The run stores its unique **runToken** and the generated asset, file, and association IDs in collection variables. [Postman Collection Runner settings](https://learning.postman.com/docs/tests-and-scripts/running-collections/intro-to-collection-runs/configure-collection-run/)

The collection creates two temporary assets and registers synthetic file locations as metadata. It checks that a unique hosting filename with no physical image stays **unverified**, and that the API rejects attempts to assign **missing** directly. When browse finds an existing file already marked **missing**, the collection checks that record through read-only asset detail. With no existing missing record, that check is reported as skipped. Preview URLs are evaluated as response values.

## Recover an interrupted run

1. Keep the same **baseUrl** and refresh **adminToken** if it expired. Retain **runToken** and **runBaseUrl** from the interrupted run. If the runner did not save the variables, recover the exact **runToken** from the asset title or request body in the run history, and set **runBaseUrl** to the exact API base used for that run.
2. Run the entire **Cleanup** folder in the Collection Runner. Cleanup finds the two exact run-specific asset titles, validates identities against any captured IDs and UUIDs, and checks detail for the run's association captions and file locations. It deletes those references before their parent assets. Re-running cleanup is safe when some records were already removed.
3. Check **Verify cleanup by run identifier** for a passing result. A successful cleanup clears **runBaseUrl** so that the next complete run can start. If cleanup reports a surviving asset, inspect the failed response and retain the run variables for recovery. A relationship added outside the collection can block asset deletion.

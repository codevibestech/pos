# Web API audit - simple report

Updated: 1 December 2026. Original performance review neeche retained hai; current Swagger/integration audit is section mein hai. Backend ya shared Neon data change nahi kiya gaya.

## Current Swagger versus web — 1 December 2026

Read the running `/api/openapi.json` through localhost:5173: **114 HTTP operations**, all operation summaries/descriptions and all 496 distinct documentation descriptions, including field/workflow/error descriptions. Reviewed query/request/success envelopes, referenced Session/Error components, shared client methods and their web/shared-UI callers. This is a source/contract audit plus synthetic browser regression, not 114 live endpoint executions or exhaustive nested-field boundary certification. Custom Zod refinements are not fully expressible in Swagger; PLAN-142 remains open.

**74 operations have a reachable current web integration; 40 are not wired into web.** An operation counted as reachable may support only part of its API capability. For example, the transactions endpoint supports purchases but the current editor posts sales; payment recording is invoice-linked Payment In, not the complete standalone Payment In/Out module. Unused typed-client methods do not count as integrated.

| API family | Swagger operations | Reachable web operations | Current mapping and limits |
| --- | ---: | ---: | --- |
| Merchant authentication | 9 | 9 | Config, registration code/register, password login, configured OTP request/verify, refresh, switch and logout. OTP is conditional on auth config. Session controller coordinates token rotation; device registration uses switch-business with a stable device ID. |
| Account and business profile/catalogues | 7 | 7 | Account context/profile, account profile PATCH, create business, business catalogues/current/PATCH. Live identity checks and tenant-scoped queries; no guessed UI roles. |
| Manage Users/invitations/activity | 14 | 0 | API/client available; web wrapper renders `ManageUsersView` without a live integration. Granular permissions remain explicitly deferred by backend. |
| Parties and definitions | 21 | 17 | Profile/list/create/PATCH/opening/archive/restore/private-bank plus category/custom-field list/create/rename/archive. Current balance is read through `GET /parties?includeBalance=true`; standalone balance/ledger and definition restores are not wired. |
| Transactions | 10 | 7 | List/detail/preview/post, sales returns, invoice-linked Payment In and cancellation. Advance allocation and invoice revision/history are not wired. Purchase/Payment Out/standalone advance flows remain missing UI coverage even though their shared endpoint exists. |
| Financial reports | 2 | 0 | Outstanding and ageing APIs exist. Report components currently use workspace party rows; ageing buckets are unavailable and outstanding is not the API's full filtered invoice report. |
| Bank accounts | 7 | 1 | Active bank list supplies expense/invoice/payment/store selectors. Cash & Bank itself is session preview; account CRUD/openings/archive/restore/static QR APIs are not connected to that screen. Running bank/cash ledgers, transfers and opening corrections are separate backend gaps. |
| Invoice Settings | 3 | 0 | Catalogues and current GET/PATCH exist. Web designer remains preview; its wrapper supplies no API adapter. Transaction preview applies server preferences, but this does not integrate the settings editor. |
| Item Settings | 2 | 2 | Current settings and versioned PATCH through inventory; barcode/print reads reuse item settings. Barcode layout persistence remains a separate local preference. |
| Online Store/Orders | 13 | 13 | Store settings GET/PATCH, public catalogue, shopper password register/login, quote/submit/known-order GET, merchant list/detail/cancel/conversion preview/post. See online-orders-plan.md for field mappings and retry constraints. |
| Item masters/categories | 7 | 6 | Create/PATCH/versioned JSON DELETE plus category list/create/PATCH. Web loads masters through inventory/items rather than the separate GET /items. |
| Inventory | 13 | 12 | Catalogue/godowns/balances/movements/batches/serial reads and godown/opening/adjustment/transfer/batch writes. Batch write exposure is partial (setup/transfer); serial opening POST has no web action. Serial identity setup alone creates no stock. |
| Item advanced pricing | 4 | 0 | Wholesale GET/PATCH and party-price PUT/DELETE exist but have no management adapter. Invoice preview can still resolve server pricing when rate fields are omitted; explicit rates intentionally override defaults. |
| Sync/health | 2 | 0 | Available APIs, not a web sync loop or health UI. Legacy browser invoice-upload scaffold remains unused. |
| **Total** | **114** | **74** | **40 operations have no web caller.** |

### Confirmed gaps and misleading UI copy

1. **Invoice revisions are available.** GET/POST `/transactions/{id}/revisions` exist, with owner/device/version restrictions and no initial payments, allocations or returns for editing. The web edit screen still says the API cannot edit posted invoices. This is a missing frontend integration and stale copy, not a missing API. Preserve original checkout shipping on online-order revisions; do not replace this with an unrestricted update.
2. **Party financial views and reports need adapters.** `GET /parties/{id}/ledger`, standalone as-of balance and `/reports/outstanding`, `/reports/ageing` exist. Party Details explicitly says financial data is unconnected. Report rows currently come from the current workspace party page and cannot stand in for all matching posted invoices or historical balances. Use report pagination/summary, not page-row sums. Outstanding APIs exclude opening/legacy settlement scope as documented.
3. **Bank metadata APIs already exist.** Cash & Bank's preview account form does not call them. Distinguish that integration work from unavailable cash/bank running-ledger adjustments/transfers/reconciliation; do not invent financial posting through bank metadata PATCH.
4. **Advanced item pricing and serial openings already have APIs.** Their management/posting controls remain missing in web. Item creation's serial list is setup only, matching the Swagger warning. Definition restore APIs likewise exist without shared Party workspace actions.
5. **Shopper Past Orders remains a real backend gap.** Merchant GET `/online-orders` is owner/manager-only. Shopper GET `/storefronts/{slug}/orders/{id}` requires an already-known own ID and returns status/total/payment/UPI summary, not a list, item details or saved address account. There is no shopper collection GET, persistent profile/address API, password recovery, or shopper OTP in the current spec. Keep merchant and shopper tokens separate.
6. **Store settings capabilities are deliberately partial.** Phone visibility uses the business phone; separate phone override, branding and MRP persistence are absent. Delivery GST is read/preserved but has no edit control. Merchant status filter is accepted by the API but not exposed in the inbox. Server order sort is newest-first only; the live ascending-sort control is correctly disabled. Slug null can release a URL at API level, but current form requires a slug; define a deliberate release action before connecting it.
7. **Swagger has numeric/refinement limits.** Example: party `creditLimitPaise` is nonnegative in the shared validator, while the generated runtime schema advertises the signed safe-integer minimum. Catalogue GST/cess ranges also differ from voucher bounds, already tracked by PLAN-008/142. Use shared validators rather than treating generated numeric bounds as sufficient validation. Inventory movement description mentions date filters, but its query defines only itemId/godownId/limit/offset; web correctly labels its date filtering as page-local. Backend documentation/schema correction belongs to the backend owner.

### Integrated request/response checks

- Typed transport uses shared paths and request/response schemas: item PATCH is flat, DELETE includes baseVersion JSON; Party/business/settings writes use their versioned changes envelopes. Private Party bank acknowledgement is sanitized, not a full profile. Optional/null and replace-array semantics must remain distinct.
- Money/quantities/rates stay paise/thousandths/basis points. Normal invoice preview omits untouched price/tax fields, displays server blockers/warnings and posts the resolved input. Online conversion separately carries original rates/delivery and requires the exact reviewed draft/token. No order confirmation is treated as payment or stock reservation.
- Merchant inbox passes q/date/offset/limit; public catalogue passes q/category/offset with a fixed page size. Both preserve server paging semantics. Parties use page/perPage, categories/definitions page until complete, transaction list uses server summary. No client-only total is presented as server-wide inbox count.
- Merchant live reads/writes run through account/business checks; current owner gates writes and manager reads the inbox. Public catalogue and shopper transport omit merchant auth/refresh; shopper Bearer is explicit. Password sessions last one hour and checkout quote tokens ten minutes; conversion review tokens fifteen minutes. Expiry/review changes require fresh explicit review.
- Financial and online mutations retain original IDs/payload after uncertain responses and reload through scoped recovery. Shared API client coordinates refresh and validates responses. Unit/browser tests cover selected ambiguity, stale and denied cases; a successful static match does not prove every deployed role/concurrency/database path.

Loading-state follow-up: Orders, Quotation, settings, storefront/account/order reads now use existing shared skeleton/spinner components rather than visible loading sentences. Screen-reader labels and error/retry controls remain. Two delayed-response regressions cover merchant list/detail waiting and resolution.

Verification for this pass is recorded in WAPI-11..18 and ONORD-25 in the single backlog. No endpoint/backend implementation or shared database write was changed.

## Kya improve hua

| Screen ya action | Pehle problem | Ab kya hota hai |
| --- | --- | --- |
| Items kholna | Items, categories aur godowns ke liye alag-alag `/me` check; requests ek ke baad ek chalti thi | Ek shared check, phir teen reads parallel. Screen-data calls **6 se 4**. Startup login check alag hai. |
| Browser tab se wapas aana | Wahi list aur supporting APIs phir chalti thi | Sirf tab return se reload nahi hota. Tested flows mein **0 extra calls**. |
| Item category ya godown save | Save ke baad unrelated lists dobara aati thi | Save response se screen update. Loaded list ke case mein **2 calls: check + save**. |
| Party ki normal details edit | Save response ignore hota tha; detail, bank aur sab balances dobara load hote the | Response se detail update. Ab **4 calls: check + PATCH, phir check + party list**. Bank/balance GET nahi. |
| Party category/custom fields save | Save ke baad poori definition list dobara aati thi | Confirmed responses se options aur field labels update. List pehle load nahi hui ho to full read zaroori hai. |
| Ek saath multiple Party custom fields save | Har field ke liye naya `/me` check | Poore save ke liye ek check; har changed field ka actual write alag rahega. |
| Party archive/restore | Current detail/bank aur page balances ko blindly refresh karta tha | List/count refresh rehte hain; blind detail/bank refresh hata. Page ke party IDs badalne par required balance reads ab bhi ho sakti hain. |
| Invoice mein item picker | Inventory mein already loaded items/categories dobara download hote the | Fresh cache reuse: warm Inventory se picker kholne par **0 extra HTTP calls**. |
| Create Item khol kar cancel karna | Cancel par bhi invoice catalogue refresh hota tha | Cancel se koi reload nahi. Successful item save ki required refresh alag hai. |
| Payment account selection | Same bank list dobara aa sakti thi | Fresh scoped bank cache reuse hota hai. Live invoice ke Bank/QR display overrides API mein supported nahi hain; visible controls limitation explain karte hain. |
| Party detail kholna | Profile ke baad bank details load hoti thi | Dono parallel; version mismatch ho to safety reread rehta hai. |
| Sales invoice cancel | Har cached module invalidate hota tha | Sirf current business ke affected financial/stock data refresh hote hain. |
| Barcode/Print Settings | Same item/settings data alag cache names se dobara aata tha | Common cache keys. Item Settings ka versioned editor kholne par fresh read jaan-boojh kar rakha hai. |
| Account/Business profile save | Review kiya; save response pehle se cache update kar raha tha | Is working behavior ko preserve kiya. Unnecessary new refresh nahi add ki. |

Doosre review mein Party edit-save, Party definition saves, multiple-field checks, archive refresh aur cancel-editor reload ke cases mile aur fix kiye. Pehle audit mein in sab write paths ki coverage complete nahi thi.

## Party edit ke baad ab kaun si calls expected hain

Normal name/phone/email/category edit mein:

1. `GET /account/me` - user aur business verify.
2. `PATCH /parties/{id}` - changes save; updated profile response mein milta hai.
3. `GET /account/me` - list refresh ka scope verify.
4. `GET /parties?...` - list update. Naam/category/phone badalne se sorting, filters aur visible rows badal sakte hain.

Bina bank/opening change ke `GET /parties/{id}`, `GET /parties/{id}/bank-details` aur saare balance GET dobara nahi chalne chahiye. Agla edit saved version use karta hai.

Bank details change karne par extra profile/bank read zaroori ho sakti hai: bank-save response poora final profile nahi deta. Opening balance change par financial reads refresh karni zaroori hain. In cases ko normal email/name edit jaisa treat nahi kiya.

Paths mein local `/api` prefix chhoda gaya hai; browser mein `/api/parties/...` dikhna normal hai.

## Speed aur use karne mein kya farak hai

- Fewer requests ka matlab kam network, auth aur database work. Independent reads parallel hain; slow sibling request ready table ko block nahi karti.
- Exact production speed, jaise 40% faster ya 500 ms faster, measure nahi ki gayi. Request counts tested hain; live latency alag measurement hai.
- Tested keyboard navigation, modal open/close, Retry, focus aur unsaved draft preservation pass hain. Permissions, server checks, mutation IDs aur financial calculations ko bypass nahi kiya.
- **Freshness tradeoff:** doosre device ke changes sirf tab return par automatically nahi aayenge. Reload, stale route visits/reconnects aur relevant successful writes fresh data laate hain. 30-second cache freshness polling timer nahi hai.
- Bank/opening balances, stock writes aur invoice cancellation ki required reads rakhi hain. Har extra GET galat nahi hota.

## Create Sales Invoice button

Party detail ka main **Create Sales Invoice** button ready invoice screen kholta hai, usi party ko selected rakhta hai. Dropdown ka Sales Invoice action bhi linked hai. Link reload karne par party dobara correctly load hoti hai. Existing global header button ka route bhi preserve hai.

Original audit mein ye sirf UI navigation tha. 2026-11-28 integration mein Sales list filters/summary, create/duplicate preview + posting, initial split payments, Record Payment In aur linked credit notes wire hue. Details, recovery behavior aur backend gaps `docs/transactions.md` mein hain. Printing/export aur full settlement history ab bhi separate hain.

## Backend ko bhejne wali list

Ye retained handoff hai. 2026-11-30 merge mein page-row balances aur safe item writes ke incoming contracts adopt hue; remaining proposals neeche scoped hain. Kisi teammate ko message nahi bheja. IDs ka status [single backlog](project-backlog.md#web-api-performance) mein hai.

| Priority / ID | Endpoint | Backend se kya chahiye aur kyon |
| --- | --- | --- |
| High WAPI-03 | `GET /parties/{id}/balance` | 2026-11-30: implemented includeBalance=true party-list option aur shared UI adoption eliminate visible-row balance fan-out. Business-wide summaries/filtering/sorting remain PART-02. Balance ledger-derived hi rehta hai. |
| High WAPI-04 | `GET /inventory/balances`, `GET /inventory/batches` | Godown screen har eligible item ki stock/batch API chalati hai. Paged warehouse-stock endpoint dein, taaki sirf required stock rows load hon. Batch IDs, tenant isolation aur stock correctness preserve hon. |
| High WAPI-05 | `GET /inventory/items` | Abhi poora catalogue milta hai; paging/search/projection contract nahi hai. Server search, category filter, sort, pagination aur light picker response dein. Exact SKU/barcode lookup bhi useful hai. Real query plans dekhkar indexes choose karein; stock movements se derive ho. |
| High WAPI-06 | `POST/PATCH/DELETE /items`; proposed `GET /items/{id}` | Retry recovery mein existing UUID check karne ke liye poora catalogue read hota hai. Incoming owner enforcement, mutation replay and delete baseVersion are implemented; single-item lookup remains useful. Partial item/batch/opening recovery aur owner/tenant checks preserve karein. |
| Medium WAPI-07 | `GET /account/me` + resource responses | Batching ke baad bhi later read group ko scope check chahiye. Verified actor/business/session metadata resource response mein dene ka contract evaluate karein, taaki separate preflight safely kam ho sake. Live membership checks remove/cache na karein. |
| Medium WAPI-08 | Inventory/item/transaction reads | Safe request/DB timings add karein, taaki network, Neon wake-up, membership lookup aur actual query cost alag samajh aaye. Private cache/version/ETag policy review karein. Sirf `304` aana proof nahi ki database work bacha. Tenant data ko public cache na karein. |
| Medium WAPI-10 | `PATCH /parties/{id}/bank-details` | Current acknowledgement version deta hai, poora final profile/timestamp nahi. Sanitized response mein confirmed `updatedAt` bhi dene ka contract evaluate karein, taaki client apne known profile aur bank input ko safely update kar sake aur extra reads kam hon. Private bank values ko replay/sync responses mein add na karein. |

Nayi polling API banane se pehle existing `GET /sync/pull` ko evaluate karein. Is audit mein koi polling/sync loop add nahi hua.

## Review aur testing ki boundary

Read paths ke saath Party create/edit/bank/opening/archive/restore/definitions, item/category/godown/stock writes, Sales cancellation aur account/business/item settings saves inspect kiye. Manage Users, Invoice Settings designer, reports aur Online Orders/Storefront ke current preview/local routes ko live API savings mein count nahi kiya. Unused legacy Axios/offline-sync code activate nahi kiya.

Browser tests synthetic responses use karte hain; production/shared Neon ko touch nahi karte. Bank/opening retry/version behavior ke shared unit tests bhi hain. Full live backend/load, all screen readers aur packaged Windows acceptance abhi separate checks hain.

Original audit ke OnlineOrderQuotation `selectedId` aur SalesInvoices `toSorted` typecheck blockers main merge/integration mein resolve ho chuke hain. Database integration cases test DB ke bina skip hote hain. Synthetic browser checks ko live database ya full production acceptance nahi kaha gaya.

Final result: **15 API/navigation browser scenarios + 3 storefront UI scenarios passed**.
API-client ke 35, contracts ke 46 aur UI ke 17 unit tests passed. Web build,
shared boundaries aur whitespace checks passed. Storefront State/caption/footer
aur deleted-order checks local preview UI ke hain, live backend savings nahi.
Desktop/mobile screenshots visually inspect kiye gaye; temporary images delete ki
gayi hain. Real backend latency ya exhaustive accessibility certification nahi ki.

Tests dobara chalane ke liye:

```sh
pnpm --filter web build
pnpm --filter web exec playwright test inventory-requests.spec.ts web-api-audit.spec.ts
pnpm --filter web exec playwright test storefront-address.spec.ts
pnpm --filter @pos/api-client test
pnpm --filter @pos/ui test
pnpm check:shared
```

Temporary failed-test diagnostics aur last-run output findings record karne ke baad remove kiye jaate hain. Ye report requested deliverable hai; retained hai. Original user screenshots/private captures preserve hain. Commit, push, deployment ya teammate message nahi hua.

# Web API audit - simple report

Updated: 27 November 2026. Is report mein current web ke API calls aur create/edit/save/archive flows ka review hai. Backend ya shared Neon data change nahi kiya gaya.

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

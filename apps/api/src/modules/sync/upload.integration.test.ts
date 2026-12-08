import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { sql } from "drizzle-orm";
import { createApiClient, ApiError, executeLocalWorkspace, previewLocalResolution } from "@pos/api-client";
import { localCommandSchema, localWorkspaceDataSchema, type LocalCommand, type CommandReceipt, type DownloadEntry } from "@pos/contracts";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
test(
  "workspace uploads preserve command identity, dependencies, atomic effects and scoped recovery",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    process.env.JWT_SECRET ??= "upload-tests-at-least-32-characters";
    const { createApp } = await import("../../app.ts");
    const { closeDb } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const { devices } = await import("../../db/schema/businesses.ts");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const client = (token: string) =>
      createApiClient({
        baseUrl,
        tokens: {
          getAccessToken: async () => token,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
      });
    const account = await createLegacyTestAccount(
      baseUrl,
      `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
      "upload synthetic password",
    );
    const businessId = uuidv7(),
      otherBusinessId = uuidv7(),
      deviceId = uuidv7(),
      otherDeviceId = uuidv7();
    for (const id of [businessId, otherBusinessId])
      await client(account.accessToken).account.createBusiness({
        id,
        name: "Upload synthetic business",
        stateCode: 29,
      });
    await withTenant(businessId, (tx) =>
      tx
        .insert(devices)
        .values([
          { id: deviceId, businessId, counterCode: "U1", platform: "windows" },
          { id: otherDeviceId, businessId, counterCode: "U2", platform: "windows" },
        ])
        .then(() => {}),
    );
    const owner = client(
      await signAccessToken({ sub: account.userId, biz: businessId, did: deviceId, role: "owner" }),
    );
    const denied = (status: number) => (error: unknown) =>
      error instanceof ApiError && error.status === status;
    const categoryId = uuidv7(),
      itemId = uuidv7();
    function command(
      operation: LocalCommand["operation"],
      resourceId: string,
      payload: object,
      dependsOn: string[] = [],
    ) {
      const mutationId = uuidv7();
      return localCommandSchema.parse({
        mutationId,
        operation,
        resourceId,
        payload: { ...payload, mutationId },
        dependsOn,
      });
    }
    const category = command("item-category.create", categoryId, {
      name: "Synthetic upload category",
    });
    const item = command(
      "item.create",
      itemId,
      { id: itemId, name: "Synthetic upload item", categoryId },
      [category.mutationId],
    );
    const accepted = (result: Awaited<ReturnType<typeof owner.sync.push>>) => {
      assert.ok(result.results.every((row) => row.status === "accepted"));
      return result.results as CommandReceipt[];
    };

    await t.test(
      "batch dependencies retain client category IDs and create an item exactly once",
      async () => {
        const first = accepted(await owner.sync.push({ commands: [category, item] }));
        assert.deepEqual(await owner.sync.push({ commands: [category, item] }), { results: first });
        assert.equal(
          (await owner.items.categories()).categories.filter((row) => row.id === categoryId).length,
          1,
        );
        assert.equal(
          (await owner.items.list()).items.find((row) => row.id === itemId)?.categoryId,
          categoryId,
        );
        assert.deepEqual((await owner.sync.command(item.mutationId)).receipt, first[1]);
      },
    );
    await t.test("concurrent retries share one receipt and reject changed content", async () => {
      const id = uuidv7(),
        create = command("godown.create", id, { name: "Synthetic upload room" });
      const results = await Promise.all([
        owner.sync.push({ commands: [create] }),
        owner.sync.push({ commands: [create] }),
      ]);
      assert.deepEqual(results[0], results[1]);
      assert.equal(
        (await owner.inventory.listGodowns()).godowns.filter((row) => row.id === id).length,
        1,
      );
      await assert.rejects(
        owner.sync.push({
          commands: [{ ...create, payload: { ...create.payload, name: "Changed retry" } }],
        }),
        denied(409),
      );
    });
    await t.test(
      "missing parents block without preventing unrelated commands; terminal conflicts replay unchanged",
      async () => {
        const absent = command("item.update", itemId, { baseVersion: 1, name: "Blocked" }, [
          uuidv7(),
        ]);
        const stale = command("item.update", itemId, { baseVersion: 999, name: "Stale" });
        const independent = command("godown.create", uuidv7(), { name: "Independent upload room" });
        const batch = await owner.sync.push({ commands: [absent, stale, independent] });
        assert.deepEqual(
          batch.results.map((row) => row.status),
          ["blocked", "conflict", "accepted"],
        );
        assert.equal((await owner.sync.command(absent.mutationId)).receipt, null);
        assert.deepEqual((await owner.sync.command(stale.mutationId)).receipt, batch.results[1]);
        assert.deepEqual(
          (await owner.sync.push({ commands: [stale] })).results[0],
          batch.results[1],
        );
      },
    );
    await t.test(
      "accepted stock command and replay publish one movement with a covering download watermark",
      async () => {
        const adjustment = command("stock.adjust", itemId, {
          itemId,
          godownId: "main",
          date: "2026-12-07",
          qtyMilli: 1250,
        });
        const receipt = accepted(await owner.sync.push({ commands: [adjustment] }))[0]!;
        assert.deepEqual((await owner.sync.push({ commands: [adjustment] })).results[0], receipt);
        assert.equal((await owner.inventory.balances({ itemId })).totalQtyMilli, 1250);
        const download = await owner.sync.startDownload({
          requestId: uuidv7(),
          cursor: null,
          formatVersion: 1,
        });
        assert.ok(download.headSeq >= receipt.appliedSeq!);
      },
    );
    await t.test(
      "receipt insertion failure rolls back existing service effects and their sync events",
      async () => {
        const id = uuidv7(),
          create = command("godown.create", id, { name: "Rolled back upload room" });
        await withTenant(businessId, (tx) =>
          tx
            .execute(
              sql.raw(
                `CREATE FUNCTION fail_upload_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.mutation_id='${create.mutationId}'::uuid THEN RAISE EXCEPTION 'synthetic receipt failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_upload_receipt BEFORE INSERT ON workspace_commands FOR EACH ROW EXECUTE FUNCTION fail_upload_receipt()`,
              ),
            )
            .then(() => {}),
        );
        try {
          await assert.rejects(owner.sync.push({ commands: [create] }), denied(500));
          assert.equal(
            (await owner.inventory.listGodowns()).godowns.some((row) => row.id === id),
            false,
          );
          assert.equal((await owner.sync.command(create.mutationId)).receipt, null);
        } finally {
          await withTenant(businessId, (tx) =>
            tx
              .execute(
                sql.raw(
                  "DROP TRIGGER fail_upload_receipt ON workspace_commands; DROP FUNCTION fail_upload_receipt()",
                ),
              )
              .then(() => {}),
          );
        }
        accepted(await owner.sync.push({ commands: [create] }));
      },
    );
      const capture=async () => {
        const manifest=await owner.sync.startDownload({requestId:uuidv7(),cursor:null,formatVersion:1,includeItemProvenance:true});
        const entries:DownloadEntry[]=[]; let offset:number|null=0;
        do { const page=await owner.sync.downloadPage(manifest.id,offset); entries.push(...page.entries);offset=page.nextOffset; } while(offset !== null);
        return localWorkspaceDataSchema.parse({records:entries.flatMap(row=>row.kind === 'record' ? [row.record] : []),stock:entries.flatMap(row=>row.kind === 'stock' ? [row.value] : []),ledger:entries.flatMap(row=>row.kind === 'ledger' ? [row.value] : []),commands:[]});
      };
    await t.test('Phase 6 local module command chains upload through existing services and reconcile with fresh reads', async () => {
      let data=await capture();
      const run=(area:'parties'|'inventory'|'business',operation:string,args:unknown[]=[]) => executeLocalWorkspace({area,operation,args,scope:{userId:account.userId,businessId},now:new Date().toISOString(),newId:uuidv7,read:()=>data,commit:save=>data.commands.push({save,status:'pending',reconciled:false})});
      const categoryId=uuidv7(),fieldId=uuidv7(),partyId=uuidv7(),godownId=uuidv7(),plainId=uuidv7(),batchItem=uuidv7(),serialItem=uuidv7(),serialId=uuidv7();
      run('parties','createCategory',[{id:categoryId,mutationId:uuidv7(),name:'Local synthetic category'}]);
      run('parties','createField',[{id:fieldId,mutationId:uuidv7(),name:'Local tag'}]);
      run('parties','create',[{id:partyId,mutationId:uuidv7(),name:'Local buyer',categoryId,customValues:[{fieldId,value:'kept'}],openingEntry:{id:uuidv7(),amountPaise:10001,asOfDate:'2026-12-01'}}]);
      run('parties','setBankDetails',[partyId,{mutationId:uuidv7(),baseVersion:1,details:{accountNumber:'0000123456789',confirmAccountNumber:'0000123456789'}}]);
      run('parties','patch',[partyId,{mutationId:uuidv7(),baseVersion:2,changes:{name:'Local renamed buyer'}}]);
      run('inventory','createGodown',[{id:godownId,mutationId:uuidv7(),name:'Local synthetic warehouse'}]);
      run('inventory','createItem',[{id:plainId,name:'Local plain product'},undefined,[{mutationId:uuidv7(),itemId:plainId,godownId:'main',qtyMilli:5000,date:'2026-12-01'}]]);
      run('inventory','transfer',[{mutationId:uuidv7(),fromGodownId:'main',toGodownId:godownId,date:'2026-12-02',lines:[{itemId:plainId,qtyMilli:1250}]}]);
      run('inventory','updateItem',[plainId,{baseVersion:1,salePricePaise:12501}]);
      run('inventory','createItem',[{id:batchItem,name:'Local batch product',tracking:{mode:'batch',batches:[]}},{mutationId:uuidv7(),itemId:batchItem,action:'save',baseVersion:1,batch:{id:uuidv7(),number:'LOCAL-LOT',openingDate:'2026-12-01',openingAllocations:[{godownId:'main',qtyMilli:2000}]}}]);
      run('inventory','createItem',[{id:serialItem,name:'Local serial product',tracking:{mode:'serial',serials:[{id:serialId,number:'LOCAL-SERIAL',openingGodownId:godownId}]}}]);
      run('inventory','postSerialOpening',[{mutationId:uuidv7(),itemId:serialItem,serialIds:[serialId],date:'2026-12-01'}]);
      run('inventory','patchItemPricing',[plainId,{mutationId:uuidv7(),baseVersion:0,wholesale:{pricePaise:12000,priceIncludesTax:false,minQtyMilli:2000}}]);
      run('inventory','putItemPartyPrice',[plainId,partyId,{mutationId:uuidv7(),baseVersion:1,pricePaise:11500,priceIncludesTax:true}]);
      run('inventory','saveItemSettings',[{mutationId:uuidv7(),baseVersion:0,changes:{mrpEnabled:true}}]);
      run('business','saveBusinessProfile',[businessId,{mutationId:uuidv7(),baseVersion:(await owner.businesses.current()).business.version,changes:{name:'Local renamed business'}}]);
      for(const entry of data.commands) {
        const [receipt]=accepted(await owner.sync.push({commands:[entry.save.command]}));
        assert.equal(receipt!.command.mutationId,entry.save.command.mutationId);
      }
      data=await capture();
      assert.deepEqual(run('parties','summary'),await owner.parties.summary());
      assert.deepEqual(run('parties','get',[partyId]),await owner.parties.get(partyId));
      assert.deepEqual(run('parties','bankDetails',[partyId]),await owner.parties.bankDetails(partyId));
      assert.deepEqual(run('inventory','balances',[{itemId:plainId}]),await owner.inventory.balances({itemId:plainId}));
      assert.deepEqual(run('inventory','listBatches',[{itemId:batchItem}]),await owner.inventory.listBatches({itemId:batchItem}));
      assert.deepEqual(run('inventory','listSerials',[{itemId:serialItem}]),await owner.inventory.listSerials({itemId:serialItem}));
      assert.deepEqual(run('inventory','itemPricing',[plainId]),await owner.items.pricing(plainId));
      assert.deepEqual(run('business','businessProfile',[businessId]),await owner.businesses.current());
    });
    await t.test('reviewed conflict replacements preserve old receipts and upload a corrected dependency chain exactly once',async()=>{
      const party=(await owner.parties.create({id:uuidv7(),mutationId:uuidv7(),name:'Recovery base party'})).party;
      let data=await capture();
      const scope={userId:account.userId,businessId},now=new Date().toISOString();
      const run=(operation:string,args:unknown[])=>executeLocalWorkspace({area:'parties',operation,args,scope,now,newId:uuidv7,read:()=>data,commit:save=>data.commands.push({save,status:'pending',reconciled:false})});
      const root=uuidv7(),child=uuidv7();
      run('patch',[party.id,{mutationId:root,baseVersion:1,changes:{name:'Local replacement'}}]);
      run('patch',[party.id,{mutationId:child,baseVersion:2,changes:{city:'Dependent local city'}}]);
      await owner.parties.patch(party.id,{mutationId:uuidv7(),baseVersion:1,changes:{name:'Other device name'}});
      const rejected=(await owner.sync.push({commands:[data.commands[0]!.save.command]})).results[0]!;
      assert.equal(rejected.status,'conflict');data.commands[0]!.status='conflict';data.commands[0]!.receipt=rejected;
      const originalCommands=data.commands;data={...await capture(),commands:originalCommands};
      const proposal=previewLocalResolution({data,scope,rootId:root,action:'replace',newRecords:false,now,newId:uuidv7});
      assert.equal(proposal.replacements.length,2);
      for(const save of proposal.replacements){const receipt=accepted(await owner.sync.push({commands:[save.command]}));assert.deepEqual(await owner.sync.push({commands:[save.command]}),{results:receipt});}
      const refreshed=(await owner.parties.get(party.id)).party;assert.equal(refreshed.name,'Local replacement');assert.equal(refreshed.city,'Dependent local city');assert.equal(refreshed.version,4);
      assert.deepEqual((await owner.sync.command(root)).receipt,rejected);assert.equal((await owner.sync.command(child)).receipt,null);
    });
    await t.test("result reads enforce tenant, device, role and forced RLS", async () => {
      const other = client(
        await signAccessToken({
          sub: account.userId,
          biz: businessId,
          did: otherDeviceId,
          role: "owner",
        }),
      );
      await assert.rejects(other.sync.command(category.mutationId), denied(404));
      await assert.rejects(other.sync.push({ commands: [category] }), denied(404));
      const tenant = client(
        await signAccessToken({
          sub: account.userId,
          biz: otherBusinessId,
          did: null,
          role: "owner",
        }),
      );
      await assert.rejects(tenant.sync.command(category.mutationId), denied(403));
      await withTenant(businessId, async (tx) => {
        const result = await tx.execute(
          sql`SELECT relforcerowsecurity FROM pg_class WHERE relname='workspace_commands'`,
        );
        assert.equal(result.rows[0]?.relforcerowsecurity, true);
      });
      await withTenant(businessId, (tx) =>
        tx
          .execute(
            sql`UPDATE memberships SET role='staff' WHERE business_id=${businessId}::uuid AND user_id=${account.userId}::uuid`,
          )
          .then(() => {}),
      );
      await assert.rejects(owner.sync.command(category.mutationId), denied(403));
      await assert.rejects(owner.sync.push({ commands: [category] }), denied(403));
    });
  },
);

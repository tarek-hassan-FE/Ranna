import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { publicCatalog } from "../lib/service-packages.ts";

test("the primary branch hides VIP services locally without touching other branches", async () => {
  const db = new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
    for (const name of (await readdir("supabase/migrations")).filter(name => name.endsWith(".sql")).sort())
      await db.exec(await readFile("supabase/migrations/" + name, "utf8"));
    const [owner, vip, later, wash, vipWash, manager] = Array.from({length:6}, () => crypto.randomUUID());
    const original = emptyWorkspace("car_wash");
    Object.assign(original.business, { name:"Pilot", branch:"Main", configured:true, joinEnabled:true });
    await db.query("insert into auth.users values ($1),($2)", [owner, manager]);
    await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "pilot@example.test", JSON.stringify(original)]);
    await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values ($1,$2,'manager@example.test','admin')", [owner, manager]);
    await db.exec("set role service_role");
    await db.query("select public.ranna_create_branch($1,$2,$3,$4,$5)", [owner, vip, owner, "VIP", ""]);
    const get = async (wid: string) => (await db.query<{data:Workspace;version:number}>("select data,version from public.ranna_workspaces where id=$1", [wid])).rows[0];
    async function commit(wid: string, command: Command, rid = crypto.randomUUID(), actor = owner) {
      const previous = await get(wid);
      const next = applyCommand(previous.data, command, rid);
      await db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,null)", [wid, previous.version, JSON.stringify(next), rid, actor, command.action]);
      return next;
    }
    const items = [
      {id:wash, title:"Exterior Wash", icon:"wash" as const, price:15000, active:true},
      {id:vipWash, title:"VIP Detail", icon:"polish" as const, price:90000, active:true},
    ];
    await commit(owner, {action:"services.configure", items});
    await commit(owner, {action:"feature.toggle", feature:"services", enabled:true});

    // Only the owner may hide services at the primary.
    await assert.rejects(commit(owner, {action:"services.availability", hiddenIds:[vipWash]}, crypto.randomUUID(), manager), /requires owner/);
    const vipVersion = (await get(vip)).version;
    await commit(owner, {action:"services.availability", hiddenIds:[vipWash]});
    assert.deepEqual((await get(owner)).data.business.services?.hiddenIds, [vipWash]);
    // Hiding at the primary leaves other branches untouched.
    assert.equal((await get(vip)).version, vipVersion);
    assert.deepEqual((await get(vip)).data.business.services?.hiddenIds ?? [], []);

    const join = (wid: string, ids: string[]) => {
      const id = crypto.randomUUID();
      return get(wid).then(({data}) => commit(wid, {action:"guest.join", id, name:"Guest", phone:"01012345678", carModel:"Sedan",
        keysHandedOver:true, services:{revision:data.business.services!.revision, ids, note:""}}, id, "join:" + wid + ":0"));
    };
    // The VIP service is not offered at the primary check-in…
    assert.deepEqual(publicCatalog((await get(owner)).data.business.services).items.map(i => i.id), [wash]);
    await assert.rejects(join(owner, [vipWash]), /unavailable/);
    // …and a forged selection is refused by the database guard as well.
    {
      const previous = await get(owner);
      const id = crypto.randomUUID();
      const next = applyCommand(previous.data, {action:"guest.join", id, name:"Guest", phone:"01012345679", carModel:"Sedan", keysHandedOver:true,
        services:{revision:previous.data.business.services!.revision, ids:[wash], note:""}}, id);
      next.guests.at(-1)!.services = {items:[{id:vipWash, title:"VIP Detail", icon:"polish", price:90000}], total:90000, currency:"EGP", note:""};
      await assert.rejects(db.query("select public.ranna_commit($1,$2,$3,$4,$5,'guest.join',null)",
        [owner, previous.version, JSON.stringify(next), id, "join:" + owner + ":0"]), /Invalid service price or package/);
    }
    await join(owner, [wash]);
    // …while the VIP branch still offers it.
    await join(vip, [vipWash]);

    // Editing the shared menu at the primary keeps its hidden list and drops removed services.
    const extra = crypto.randomUUID();
    await commit(owner, {action:"services.configure", items:[...items, {id:extra, title:"Interior", icon:"interior", price:5000, active:true}]});
    assert.deepEqual((await get(owner)).data.business.services?.hiddenIds, [vipWash]);
    assert.deepEqual((await get(vip)).data.business.services?.hiddenIds, []);
    assert.equal((await get(vip)).data.business.services?.items.length, 3);
    // The database refuses a configure that silently changes the primary's hidden list.
    {
      const previous = await get(owner);
      const rid = crypto.randomUUID();
      const next = applyCommand(previous.data, {action:"services.configure", items}, rid);
      next.business.services!.hiddenIds = [];
      await assert.rejects(db.query("select public.ranna_commit($1,$2,$3,$4,$5,'services.configure',null)",
        [owner, previous.version, JSON.stringify(next), rid, owner]), /Invalid branch menu/);
    }

    // A new branch starts with the full menu, not the primary's hidden list.
    await db.query("select public.ranna_create_branch($1,$2,$3,$4,$5)", [owner, later, owner, "Later", ""]);
    const created = (await get(later)).data.business.services;
    assert.equal(created?.items.length, 3);
    assert.deepEqual(created?.hiddenIds ?? [], []);

    // Removing the hidden service from the menu prunes it from the primary's list.
    await commit(owner, {action:"services.configure", items:[items[0]]});
    assert.deepEqual((await get(owner)).data.business.services?.hiddenIds, []);
  } finally { await db.close(); }
});

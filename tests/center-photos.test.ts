import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { emptyWorkspace } from "../lib/access.ts";
import { photoStorageLimit, photoUploadLimit } from "../lib/center-photos.ts";
import { optimizeCenterPhoto } from "../lib/photo-processing.ts";

test("uploads become bounded WebP images without identifying metadata",async()=>{
  const file=await sharp({create:{width:1600,height:1000,channels:3,background:"#425745"}})
    .withMetadata({orientation:6}).jpeg().toBuffer();
  const clean=await optimizeCenterPhoto(file,"image/jpeg");
  const actual=await sharp(clean).metadata();
  assert.deepEqual([actual.format,actual.width,actual.height],["webp",625,1000]);
  assert.equal(actual.exif,undefined);
  assert.equal(actual.orientation,undefined);
  assert.ok(clean.length<=photoStorageLimit);
  await assert.rejects(optimizeCenterPhoto(file,"image/png"),{status:422});
  await assert.rejects(optimizeCenterPhoto(file.subarray(0,12),"image/jpeg"),{status:422});
  await assert.rejects(optimizeCenterPhoto(Buffer.from("<svg/>"),"image/webp"),{status:422});
  await assert.rejects(optimizeCenterPhoto(Buffer.alloc(photoUploadLimit+1),"image/jpeg"),{status:413});
});

test("logos stay small and keep transparency",async()=>{
  const file=await sharp({create:{width:1200,height:800,channels:4,background:{r:21,g:60,b:50,alpha:0}}}).png().toBuffer();
  const logo=await optimizeCenterPhoto(file,"image/png","logo");
  const actual=await sharp(logo).metadata();
  assert.deepEqual([actual.format,actual.width,actual.height,actual.hasAlpha],["webp",512,341,true]);
});

test("photos are independently managed per branch and only published for visible centers",async()=>{
  const db=new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
    for(const name of (await readdir("supabase/migrations")).filter(file=>file.endsWith(".sql")).sort())
      await db.exec(await readFile("supabase/migrations/"+name,"utf8"));

    const [owner,other,branch]=Array.from({length:3},()=>crypto.randomUUID());
    const workspace=emptyWorkspace("car_wash");
    Object.assign(workspace.business,{name:"Wash",branch:"Home",configured:false});
    await db.query("insert into auth.users values($1),($2)",[owner,other]);
    await db.query("select public.ranna_provision_owner($1,'owner@example.test',$3), public.ranna_provision_owner($2,'other@example.test',$3)",[owner,other,JSON.stringify(workspace)]);
    await db.exec("set role service_role");

    const photo=await sharp({create:{width:20,height:20,channels:3,background:"#aab295"}}).webp().toBuffer();
    const save=async(wid:string, scope:string, expected:string|null, bytes:Buffer|null, actor=owner)=>{
      const result=await db.query<{id:string|null}>("select public.ranna_save_center_photo($1,$2,$3,$4,$5) id",[wid,actor,scope,expected,bytes?.toString("hex")??null]);
      return result.rows[0].id;
    };
    const refs=async(wids:string[])=>{
      const result=await db.query<{center_id:string;photo_id:string}>("select * from public.ranna_center_photo_refs($1)",[wids]);
      return Object.fromEntries(result.rows.map(row=>[row.center_id,row.photo_id]));
    };
    const published=async(id:string)=>{
      const result=await db.query<{image:string|null}>("select public.ranna_public_center_photo($1) image",[id]);
      return result.rows[0].image;
    };
    await assert.rejects(save(owner,"branch",null,photo,other),/Owner access required/);
    const center=await save(owner,"center",null,photo);
    const primary=await save(owner,"branch",null,photo);
    assert.deepEqual(await refs([owner]),{});
    assert.equal(await published(center!),null);
    assert.equal(await published(primary!),null);

    await db.query("update public.ranna_workspaces set data=jsonb_set(data,'{business,configured}','true') where id=$1",[owner]);
    await db.query("select public.ranna_create_branch($1,$2,$1,'Second','')",[owner,branch]);
    assert.deepEqual(await refs([owner,branch,other]),{[owner]:primary,[branch]:center});
    assert.deepEqual(await refs([owner,branch]),{[owner]:primary,[branch]:center});
    const first=await save(branch,"branch",null,photo);
    const next=await save(branch,"branch",first,photo);
    assert.notEqual(next,first);
    await assert.rejects(save(branch,"branch",first,null),/Photo changed/);
    assert.deepEqual(await refs([owner,branch]),{[owner]:primary,[branch]:next});
    assert.equal(await published(first!),null);
    assert.deepEqual(Buffer.from((await published(next!))!,"base64"),photo);
    await save(branch,"branch",next,null);
    assert.deepEqual(await refs([owner,branch]),{[owner]:primary,[branch]:center});

    const logoRef=async(wid:string)=>(await db.query<{id:string|null}>("select public.ranna_center_logo_ref($1) id",[wid])).rows[0].id;
    assert.equal(await logoRef(branch),null);
    const logo=await save(branch,"logo",null,photo);
    assert.equal(await logoRef(owner),logo);
    assert.equal(await logoRef(branch),logo);
    assert.equal(await logoRef(other),null);
    assert.deepEqual(await refs([owner,branch]),{[owner]:primary,[branch]:center});
    assert.deepEqual(Buffer.from((await published(logo!))!,"base64"),photo);
    await assert.rejects(save(owner,"logo",null,photo),/Photo changed/);
    await assert.rejects(save(owner,"cover",null,photo),/Invalid photo scope/);

    await db.query("update public.ranna_business_plans set access_enabled=false where workspace_id=$1",[owner]);
    assert.deepEqual(await refs([owner,branch]),{});
    assert.equal(await published(center!),null);
    assert.equal(await logoRef(branch),null);
    assert.equal(await published(logo!),null);
    await assert.rejects(save(branch,"branch",null,photo),/Location is unavailable/);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query("select * from public.ranna_center_photos"),/permission denied/);
    await assert.rejects(published(center!),/permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});

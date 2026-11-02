import {test} from "node:test";
import assert from "node:assert/strict";
import {frequencyBuckets,cutoff,daysSince,share,lapsedMinVisits} from "../lib/guest-insights.ts";

test("frequency buckets cover every visit count exactly once",()=>{
  for(const visits of [1,2,3,4,9,10,250]){
    const matches=frequencyBuckets.filter(b=>visits>=b.min&&(b.max===null||visits<=b.max));
    assert.equal(matches.length,1,`visits=${visits}`);
  }
  // Lapsed regulars start where one-time guests end.
  assert.equal(lapsedMinVisits,frequencyBuckets[0].max+1);
});

test("lapse cutoff and days since last visit agree",()=>{
  const now=Date.parse("2026-11-02T10:00:00Z");
  assert.equal(cutoff(60,now),"2026-09-03T10:00:00.000Z");
  assert.equal(daysSince(cutoff(60,now),now),60);
  assert.equal(daysSince("2026-11-02T09:00:00Z",now),0);
  assert.equal(daysSince("2026-11-03T09:00:00Z",now),0);
});

test("share rounds and handles an empty directory",()=>{
  assert.equal(share(0,0),0);
  assert.equal(share(1,3),33);
  assert.equal(share(2,3),67);
});

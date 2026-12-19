const {test,after}=require('node:test');
const assert=require('node:assert/strict');
Object.assign(process.env,{DB_HOST:'127.0.0.1',DB_NAME:'test',DB_USER:'test',DB_PASSWORD:'test'});
const {windowFor,scoped}=require('../repositories/analyticsRepository');
after(()=>require('../config/db').end());
test('UTC date windows include today and cross month and year boundaries',()=>{
 const w=windowFor({days:'7'},new Date('2026-01-02T23:40:00Z'));
 assert.equal(w.start.toISOString(),'2025-12-27T00:00:00.000Z');
 assert.equal(w.end.toISOString(),'2026-01-03T00:00:00.000Z');
 assert.equal(windowFor({}).days,30);
 for(const query of [{days:'0'},{days:'7;DROP TABLE'},{days:['7','30']},{extra:'1'}])assert.throws(()=>windowFor(query),{status:400});
});
test('role scopes fail closed and bind identity',()=>{
 assert.deepEqual(scoped({role:'admin'}),['',[]]);
 assert.match(scoped({role:'driver',id:42})[0],/active_dispatches/);
 assert.deepEqual(scoped({role:'driver',id:42})[1],[42]);
 assert.match(scoped({role:'hospital_staff',id:99})[0],/hospital_staff_assignments/);
 assert.throws(()=>scoped({role:'guest'}),{status:403});
});

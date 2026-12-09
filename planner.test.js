// Run: node planner.test.js
const D=require('./site/data.js'),P=require('./site/planner.js');const A=require('assert');
// the checks below use base ratios, so today's real bonuses are set aside; made-up ones are tried at the end
D.BONUS.length=0;
const acct=(cards,points,miles={})=>({cards,points,miles});
const F=(opts,cash=3000,seats=2)=>({cash,seats,opts});
const o=(pid,miles,taxes=60,seats)=>({pid,miles,taxes,cur:'USD',seats});
let p;
p=P.plan(F([o('avios',63500,293)]),1,acct(['csp'],{chase:142000}));A.equal(p.verdict,'points');A.equal(p.best.sends[0].pts,64000);A.equal(p.best.sends[0].left,78000);
p=P.plan(F([o('avios',63500,293)]),1,acct(['cfu'],{chase:142000}));A.equal(p.verdict,'short');A.equal(p.unlock,'chase');
p=P.plan(F([o('avios',63500,293)],500),1,acct(['csp'],{chase:142000}));A.equal(p.verdict,'cash');
p=P.plan(F([o('aeroplan',75000)]),2,acct(['csp','ago'],{chase:100000,amex:60000}));A.equal(p.verdict,'points');A.deepEqual(p.best.sends.map(s=>[s.bank,s.pts]),[['chase',100000],['amex',50000]]);
p=P.plan(F([o('aeroplan',75000)]),2,acct(['csp','ago'],{chase:100000,amex:20500}));A.equal(p.verdict,'short');A.equal(p.best.short,29500);
p=P.plan(F([o('aeroplan',75000)],3000,1),2,acct(['csp'],{chase:400000}));A.equal(p.verdict,'seats');
p=P.plan(F([o('united',50000)]),1,acct([],{}, {united:60000}));A.equal(p.best.ownLeft,10000);
p=P.plan(F([o('united',50000)]),1,acct(['csp'],{chase:30000}, {united:25500}));A.equal(p.best.sends[0].pts,25000);
p=P.plan(F([o('emirates',80000)],9000),1,acct(['tdc'],{citi:200000}));A.equal(p.best.sends[0].pts,143000); // 80000/.56=142857
p=P.plan(F([o('aa',50000)],9000),1,acct(['tdc'],{citi:200000}));A.equal(p.verdict,'short');A.equal(p.unlock,'citi');
p=P.plan(F([o('jal',30100)],9000),1,acct(['ovx'],{cap1:200000}));A.equal(p.best.sends[0].pts,40200);
p=P.plan(F([o('atmos',1000)],9000),1,acct([],{bilt:5000}));A.equal(p.best.sends[0].pts,2000);
p=P.plan(F([o('delta',300000)],9000),1,acct(['apl'],{amex:400000}));A.equal(p.best.fees,99);
p=P.plan(F([o('avios',60000)]),1,acct(['csp','ago'],{chase:70000,amex:90000}));A.equal(p.best.sends[0].bank,'amex');
p=P.plan(F([o('avios',60000)]),1,acct(['csp'],{}));A.equal(p.verdict,'setup');
p=P.plan({cash:null,seats:0,opts:[{pid:'avios',miles:60000,taxes:null}]},2,acct(['csp'],{chase:130000}));A.equal(p.verdict,'points');A.equal(p.best.cpp,null);
// everything recommended must actually deliver enough miles and never overspend
let n=0;for(const to of ['NRT','LHR','SYD','DOH','CUN','JFK'])for(const cab in D.CABIN)for(const tr of [1,2]){
 const a=acct(['csp','ago','ovx','tdc'],{chase:142000,amex:96500,cap1:50300,citi:40000,bilt:9000},{united:21000,aa:33000});
 for(const f of D.sampleSearch({from:'LAX',to,d1:'2026-12-17',d2:'2027-03-30',cabin:cab},'2026-12-03')){
  const p=P.plan(f,tr,a);n++;for(const w of p.ways.filter(w=>w.ok)){
   let got=w.own;for(const s of w.sends){A.ok(s.left>=0);got+=Math.floor(s.pts*P.rate(s.bank,w.pid,P.level(a,s.bank))+1e-9);}
   A.ok(got>=w.miles,JSON.stringify(w));}}}
console.log('all good,',n,'sample flights checked');
p=P.plan(F([o('lifemiles',50000)],9000),1,acct(['cic','tdc'],{chase:88000,citi:40000}));A.equal(p.best.short,32000);A.equal(p.best.of,'citi');A.equal(p.unlock,undefined);
p=P.plan(F([o('united',50000)],9000),1,acct([],{}, {united:20000}));A.equal(p.best.of,'miles');A.equal(p.best.short,30000);
p=P.plan(F([o('delta',50000)],9000),1,acct(['csp'],{chase:90000}));A.equal(p.best.reach,false);
p=P.plan(F([o('avios',60000)],9000),1,acct(['csp'],{chase:50500}));A.equal(p.best.short,9500);
console.log('shortfall cases good');
// two banks together: spend the least, not simply the biggest bank first
p=P.plan(F([o('virgin',66000)],9000),1,acct(['csr','tst'],{chase:59000,citi:89000}));A.equal(p.best.points,69000);
p=P.plan(F([o('emirates',50000)],9000),1,acct(['apl','ovx'],{amex:62000,cap1:65000}));A.equal(p.best.points,62600);
console.log('two-bank cases good');
// ---------- two flights from one account: nothing may be counted twice ----------
const G=(opts,cash=null)=>({date:'2027-01-10',cash,opts});
// what is left after paying: bank points go down, spare miles stay in the airline
let a0=acct(['csp'],{chase:100000},{avios:500});p=P.plan(G([o('avios',60000)]),1,a0);let left=P.after(a0,p.best);
A.equal(left.points.chase,40000);A.equal(left.miles.avios,500);A.equal(a0.points.chase,100000);A.equal(a0.miles.avios,500);
a0=acct([],{bilt:5000});p=P.plan(G([o('atmos',1000)]),1,a0);left=P.after(a0,p.best);A.equal(left.points.bilt,3000);A.equal(left.miles.atmos,1000);
// 60,000 covers either flight, not both
let r=P.pair(G([o('avios',60000)]),G([o('avios',60000)]),1,acct(['csp'],{chase:60000}));
A.equal(r.verdict,'one');A.ok(r.legs[0].covered&&!r.legs[1].covered);A.equal(r.legs[1].p.best.short,60000);
r=P.pair(G([o('avios',60000)]),G([o('avios',60000)]),1,acct(['csp'],{chase:120000}));
A.equal(r.verdict,'both');A.equal(r.legs[0].way.sends[0].left,60000);A.equal(r.legs[1].way.sends[0].left,0);
// airline miles aren't counted twice either
r=P.pair(G([o('united',50000)]),G([o('united',50000)]),1,acct([],{}, {united:60000}));
A.equal(r.verdict,'one');A.equal(r.legs[1].p.best.short,40000);
// spending everything on the first leg still reads as short, not as "add your points"
r=P.pair(G([o('united',50000)]),G([o('united',50000)]),1,acct([],{}, {united:50000}));
A.equal(r.verdict,'one');A.equal(r.legs[1].p.verdict,'short');
// the first flight must leave the bank the second one needs: only Chase reaches United
r=P.pair(G([o('avios',60000)]),G([o('united',60000)]),1,acct(['csp','ago'],{chase:60000,amex:60000}));
A.equal(r.verdict,'both');A.deepEqual(r.legs.map(l=>l.way.sends.map(s=>s.bank).join()),['amex','chase']);
r=P.pair(G([o('avios',60000)]),G([o('united',40000)]),1,acct(['csp','ago'],{chase:60000,amex:40000}));
A.equal(r.verdict,'both');A.deepEqual(r.legs[0].way.sends.map(s=>[s.bank,s.pts]),[['amex',40000],['chase',20000]]);A.equal(r.legs[1].way.sends[0].pts,40000);
// a cheaper pair beats paying the first flight its favourite way, and travelers are counted
r=P.pair(G([o('avios',30000)]),G([o('avios',30000)]),2,acct(['csp'],{chase:119000}));A.equal(r.verdict,'one');
r=P.pair(G([o('avios',30000)]),G([o('avios',30000)]),2,acct(['csp'],{chase:120000}));A.equal(r.verdict,'both');
// cash on one leg leaves the points for the other
r=P.pair(G([o('avios',60000,60)],200),G([o('avios',60000,60)]),1,acct(['csp'],{chase:60000}));
A.equal(r.verdict,'both');A.equal(r.legs[0].way,null);A.equal(r.legs[1].way.points,60000);
let t=P.totals(r.legs);A.deepEqual([t.miles,t.taxes,t.cash,t.unknown],[60000,60,200,0]);
// totals: both legs, everyone traveling, unknown taxes counted as unknown, bank fees added
r=P.pair(G([o('delta',20000,null)]),G([o('avios',10000,25)]),2,acct(['apl'],{amex:100000}));
t=P.totals(r.legs);A.equal(t.miles,60000);A.equal(t.taxes,50+24);A.equal(t.unknown,1);
// nothing saved yet, or not enough seats
A.equal(P.pair(G([o('avios',1000)]),G([o('avios',1000)]),1,acct(['csp'],{})).verdict,'setup');
A.equal(P.pair(G([o('avios',1000,60,1)]),G([o('avios',1000)]),2,acct(['csp'],{chase:9000})).verdict,'seats');
// over many random accounts: "both" must really be affordable from the one account
let both=0,seed=7;const rnd=k=>{seed=(seed*48271)%2147483647;return seed%k;};
for(let i=0;i<400;i++){
 const a=acct(['csp','ago','ovx','tsp'],{chase:rnd(120)*1000,amex:rnd(90)*1000,cap1:rnd(90)*1000,citi:rnd(60)*1000,bilt:rnd(30)*1000},{united:rnd(40)*1000,avios:rnd(20)*1000});
 const pids=['avios','united','flyingblue','aeroplan','virgin','qantas','aa'],f=()=>G([o(pids[rnd(7)],(5+rnd(90))*1000),o(pids[rnd(7)],(5+rnd(90))*1000)]),n=1+rnd(2),x=f(),y=f(),res=P.pair(x,y,n,a);
 if(res.verdict!=='both')continue;both++;
 const spent={},used={};
 for(const l of res.legs){for(const s of l.way.sends)spent[s.bank]=(spent[s.bank]||0)+s.pts;used[l.way.pid]=(used[l.way.pid]||0)+l.way.own;}
 for(const b in spent)A.ok(spent[b]<=a.points[b],'bank spent twice '+b);
 for(const m in used){const sent=res.legs.filter(l=>l.way.pid===m).reduce((s,l)=>s+l.way.sends.reduce((z,w)=>z+w.got,0),0);A.ok(used[m]<=(a.miles[m]||0)+sent,'miles spent twice '+m);}
}
A.ok(both>40,String(both));
console.log('two-flight cases good,',both,'random pairs checked');
// ---------- limited-time transfer bonuses count until their last day ----------
const bonus=(...l)=>{D.BONUS.length=0;D.BONUS.push(...l);},far=(bank,pid,extra,until='2999-12-31')=>({bank,pid,extra,until});
bonus(far('chase','virgin',.4));
p=P.plan(F([o('virgin',12000)],9000),1,acct(['csp'],{chase:50000}));A.equal(p.best.sends[0].pts,9000);A.equal(p.best.sends[0].got,12600);A.equal(p.best.sends[0].left,41000);
// only that bank and that program
p=P.plan(F([o('virgin',12000)],9000),1,acct(['ago'],{amex:50000}));A.equal(p.best.sends[0].pts,12000);
p=P.plan(F([o('avios',12000)],9000),1,acct(['csp'],{chase:50000}));A.equal(p.best.sends[0].pts,12000);
// it can be what makes a flight affordable, and shrinks what you're short
p=P.plan(F([o('virgin',12000)],9000),1,acct(['csp'],{chase:9000}));A.equal(p.verdict,'points');
p=P.plan(F([o('virgin',60000)],9000),1,acct(['csp'],{chase:20000}));A.equal(p.best.short,23000);A.equal(p.best.of,'chase');
// a card that sends at a worse rate gets the bonus on that rate
p=P.plan(F([o('virgin',9800)],9000),1,acct(['tdc'],{citi:50000}));A.equal(p.best.sends[0].pts,14000);
bonus(far('citi','virgin',.4));p=P.plan(F([o('virgin',9800)],9000),1,acct(['tdc'],{citi:50000}));A.equal(p.best.sends[0].pts,10000);
// ends after its last day; the plain ratio table never includes it
bonus(far('chase','virgin',.4,'2026-12-30'));
A.equal(P.bonus('chase','virgin','2026-12-30').extra,.4);A.equal(P.bonus('chase','virgin','2026-12-31'),null);A.equal(P.bonus('amex','virgin','2026-12-01'),null);
A.equal(P.rate('chase','virgin','full'),1);
bonus(far('chase','virgin',.4,'2020-01-01'));p=P.plan(F([o('virgin',12000)],9000),1,acct(['csp'],{chase:50000}));A.equal(p.best.sends[0].pts,12000);
// two flights with a bonus: paid in the order shown, outbound first, and miles left over from one transfer are used by the next, counted once
bonus(far('chase','virgin',.4));
r=P.pair(G([o('virgin',12000)]),G([o('virgin',15000)]),1,acct(['csp'],{chase:100000}));
A.equal(r.verdict,'both');A.deepEqual(r.legs.map(l=>[l.way.own,l.way.sends[0].pts,l.way.sends[0].left]),[[0,9000,91000],[600,11000,80000]]);
bonus();
console.log('transfer bonus cases good');
// ---------- unconfirmed taxes: a price counted without them looks cheaper than it is, so it comes after listed ones everywhere ----------
const mine=acct(['csp'],{chase:200000}),ranked=(taxes,miles,who=mine)=>P.rank(P.plan(F([o('avios',miles,taxes)],null),1,who));
// a seat you can book with unconfirmed taxes ranks after every one with listed taxes, however dear
A.ok(ranked(null,60000)>ranked(200,70000));A.ok(ranked(null,5000)>ranked(2000,190000)+500);
// among themselves they keep the usual order, and they still come before a seat you can't book
A.ok(ranked(null,60000)<ranked(null,70000));A.ok(ranked(null,60000)<ranked(50,900000));
// before any points are saved, the same
const none=acct(['csp'],{});A.ok(ranked(null,60000,none)>ranked(200,70000,none));
// listed taxes rank by what they cost; seats you can't book by how short you are; a typed cash price by itself
p=P.plan(F([o('avios',60000,50)],null),1,mine);A.equal(P.rank(p),950);A.equal(P.unsure(p),false);
p=P.plan(F([o('avios',900000,null)],null),1,mine);A.equal(p.verdict,'short');A.equal(P.unsure(p),false);
p=P.plan(F([o('avios',60000,null)],200),1,mine);A.equal(p.verdict,'cash');A.equal(P.rank(p),200);A.equal(P.unsure(p),false);
A.equal(P.unsure(P.plan(F([o('avios',60000,null)],null),1,mine)),true);
// how to pay: a program with listed taxes is suggested first, even for more points. The other stays among the other ways
const two=()=>[o('avios',40000,null),o('virgin',60000,50)];
p=P.plan(F(two(),null),1,mine);A.equal(p.best.pid,'virgin');A.ok(p.ways.some(w=>w.ok&&w.pid==='avios'));
// but never over one you can actually pay
p=P.plan(F(two(),null),1,acct(['csp'],{chase:45000}));A.equal(p.verdict,'points');A.equal(p.best.pid,'avios');
// when you can't pay either, the one you're least short for, as before
p=P.plan(F(two(),null),1,acct(['csp'],{chase:10000}));A.equal(p.verdict,'short');A.equal(p.best.pid,'avios');
// before any points are saved: the one with listed taxes, or the fewest miles when none is listed
p=P.plan(F(two(),null),1,none);A.equal(p.verdict,'setup');A.equal(p.cheapest.pid,'virgin');
p=P.plan(F([o('avios',60000,null),o('virgin',40000,null)],null),1,none);A.equal(p.cheapest.pid,'virgin');
// two flights: as many with listed taxes as your points allow, even for more points
const legPids=r=>r.legs.map(l=>l.way.pid).sort().join();
r=P.pair(G(two()),G(two()),1,mine);A.equal(r.verdict,'both');A.equal(legPids(r),'virgin,virgin');
r=P.pair(G(two()),G(two()),1,acct(['csp'],{chase:105000}));A.equal(r.verdict,'both');A.equal(legPids(r),'avios,virgin');
r=P.pair(G(two()),G(two()),1,acct(['csp'],{chase:85000}));A.equal(r.verdict,'both');A.equal(legPids(r),'avios,avios');
console.log('unconfirmed taxes order good');

/* The decision maker: given a flight, how many people, and one account's cards and points, what is the best way to pay?
   No screen code in here, so it can be tested on its own. */
(function(root){
'use strict';
var D=(typeof module!=='undefined'&&module.exports)?require('./data.js'):root.PointsHoggerData;

/* A point is treated as worth 1.5 cents, unless the account says what a point is worth to it (Settings). Below that, cash is the better deal. */
var POINT_CENTS=1.5;
/* the account's own value of a point, in cents: acct.cents, or acct.set.cents as saved, else 1.5 */
function worth(acct){var c=acct&&(acct.cents||(acct.set&&acct.set.cents));return c>=.5&&c<=5?c:POINT_CENTS;}

/* Can this account move this bank's points to airlines? full, part (worse rate) or none */
function level(acct,bankId){
  var b=D.BANK[bankId],best='none';
  if(b.open)return 'full';
  b.cards.forEach(function(c){
    if(acct.cards.indexOf(c.id)<0)return;
    if(c.t==='full')best='full';else if(c.t==='part'&&best==='none')best='part';
  });
  return best;
}
function rate(bankId,pid,lvl){
  var r=D.TRANSFERS[bankId][pid]||0;
  if(!r||lvl==='none')return 0;
  if(lvl==='part')return pid==='aa'?0:r*.7;
  return r;
}
/* today on this device, as 2026-12-04 */
function today(){var d=new Date(),two=function(n){return(n<10?'0':'')+n;};return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());}
/* the limited-time bonus running on this day for sending from this bank to this program, or null */
function bonus(bankId,pid,day){
  var on=day||today();
  return D.BONUS.filter(function(x){return x.bank===bankId&&x.pid===pid&&x.until>=on;})[0]||null;
}
/* the limited-time bonus running on this day for sending from this bank to this hotel program, or null */
function hotelBonus(bankId,prog,day){
  var on=day||today();
  return D.HOTELBONUS.filter(function(x){return x.bank===bankId&&x.prog===prog&&x.until>=on;})[0]||null;
}
/* what really arrives per point today: the card's rate, plus any bonus running now */
function rateNow(bankId,pid,lvl){
  var x=bonus(bankId,pid);
  return rate(bankId,pid,lvl)*(x?1+x.extra:1);
}
/* points to send so at least `miles` arrive, in the steps the bank allows */
function toSend(bankId,miles,r){
  var b=D.BANK[bankId];
  return Math.max(b.min,Math.ceil(miles/r/b.step-1e-9)*b.step);
}
function sendable(bankId,bal){
  var b=D.BANK[bankId],n=Math.floor(bal/b.step)*b.step;
  return n<b.min?0:n;
}
/* Amex charges a small fee to send points to Delta: 60 cents per 1,000 points, $99 at most */
function fee(bankId,pid,pts){return bankId==='amex'&&pid==='delta'?Math.min(99,pts*.0006):0;}
function usd(o){return o.taxes!=null&&(!o.cur||o.cur==='USD');}
/* A seat you could book (or would, once your points are saved) whose taxes aren't listed was counted without them, so it looks
   cheaper than it is. Wherever the app picks a best one, it comes after every one whose taxes are listed.
   A typed cash price, and a seat you can't book, don't depend on them. */
function unsure(p){
  var seat=p.verdict==='points'?p.best:p.verdict==='setup'?p.cheapest:null;
  return !!seat&&!usd(seat);
}

function finish(w,o,f,n,c){
  var fees=w.sends.reduce(function(s,x){return s+x.fee;},0);
  w.pid=o.pid;w.miles=o.miles*n;w.taxes=o.taxes==null?null:o.taxes*n;w.cur=o.cur||'USD';w.approx=!!o.approx;w.fees=fees;w.date=o.date;w.id=o.id;
  w.points=w.own+w.sends.reduce(function(s,x){return s+x.pts;},0);
  w.cost=(usd(o)?o.taxes*n:0)+fees+w.points*c/100;
  w.cpp=f.cash!=null&&usd(o)&&w.points?Math.max(0,(f.cash*n-o.taxes*n-fees)/w.points*100):null;
  return w;
}

/* every way to pay for one program's seat */
function waysFor(f,o,n,acct,force){
  var need=o.miles*n,have=acct.miles[o.pid]||0,own=Math.min(have,need),rest=need-own,ways=[],banks=[],sends,c=worth(acct);
  if(rest<=0)return [finish({ok:true,own:own,ownLeft:have-own,sends:[],short:0},o,f,n,c)];
  D.BANKS.forEach(function(b){
    var bal=acct.points[b.id]||0,r=rateNow(b.id,o.pid,force===b.id?'full':level(acct,b.id));
    if(r&&bal)banks.push({id:b.id,bal:bal,r:r,max:sendable(b.id,bal)});
  });
  function send(b,pts){return {bank:b.id,pts:pts,got:Math.floor(pts*b.r+1e-9),left:b.bal-pts,fee:fee(b.id,o.pid,pts)};}
  banks.forEach(function(b){
    var pts=toSend(b.id,rest,b.r);
    if(pts<=b.max)ways.push(finish({ok:true,own:own,ownLeft:0,sends:[send(b,pts)],short:0},o,f,n,c));
  });
  if(ways.length)return ways;
  /* no single bank is enough: use them together */
  var use=together(banks.filter(function(b){return b.max;}),rest,o.pid,c);
  sends=use.parts.map(function(u){return send(u.b,u.pts);});
  var gap=use.left>0?missing(o.pid,use.left,sends,acct,own>0):{short:0};
  return [finish({ok:use.left<=0,own:own,ownLeft:0,sends:sends,short:gap.short,of:gap.of,reach:!!gap.of},o,f,n,c)];
}

function arrives(b,pts){return Math.floor(pts*b.r+1e-9);}
/* take from these banks in this order until enough miles arrive */
function fill(order,rest){
  var left=rest,parts=[];
  order.forEach(function(b){
    if(left<=0)return;
    var pts=Math.min(b.max,toSend(b.id,left,b.r));
    parts.push({b:b,pts:pts});left-=arrives(b,pts);
  });
  if(left>0)return {parts:parts,left:left};
  /* rounding up at the end can leave room for an earlier bank to send less, worst rate first */
  parts.slice().sort(function(x,y){return x.b.r-y.b.r;}).forEach(function(u){
    var need=arrives(u.b,u.pts)+left,pts=need>0?Math.min(u.pts,toSend(u.b.id,need,u.b.r)):0;
    left+=arrives(u.b,u.pts)-arrives(u.b,pts);u.pts=pts;
  });
  return {parts:parts.filter(function(u){return u.pts;}),left:left};
}
function orders(list){
  if(list.length<2)return [list];
  return list.reduce(function(all,x,i){
    return all.concat(orders(list.slice(0,i).concat(list.slice(i+1))).map(function(tail){return [x].concat(tail);}));
  },[]);
}
/* which banks to combine: try every order and keep the one that costs least (points and any transfer fee).
   Biggest first is tried first, so it wins a tie. If even that falls short, no order can do better. */
function together(banks,rest,pid,c){
  banks.sort(function(a,b){return b.max*b.r-a.max*a.r;});
  var best=fill(banks,rest),from=banks;
  if(best.left>0)return best;
  function cost(x){return x.parts.reduce(function(s,u){return s+u.pts*c/100+fee(u.b.id,pid,u.pts);},0);}
  function consider(order){
    var next=fill(order,rest),d=cost(next)-cost(best);
    if(next.left<=0&&(d<-.001||(d<.001&&next.parts.length<best.parts.length))){best=next;from=order;}
  }
  orders(banks).slice(1).forEach(consider);
  /* a few steps less from one bank can beat rounding up (or a smallest amount) at the next */
  var order=from;
  order.forEach(function(b,i){
    var part=best.parts.filter(function(u){return u.b.id===b.id;})[0],rule=D.BANK[b.id];
    for(var k=1;part&&k<=3&&part.pts-k*rule.step>=rule.min;k++)
      consider(order.slice(0,i).concat({id:b.id,bal:b.bal,r:b.r,max:part.pts-k*rule.step},order.slice(i+1)));
  });
  return best;
}

/* how many more points would close the gap, and from which bank (only banks this person really uses) */
function missing(pid,left,sends,acct,hasMiles){
  var out={short:hasMiles?left:0,of:hasMiles?'miles':null};
  D.BANKS.forEach(function(b){
    var bal=acct.points[b.id]||0,r=rateNow(b.id,pid,level(acct,b.id));
    if(!r||(b.open&&!bal))return;
    var s=sends.find(function(x){return x.bank===b.id;}),sent=s?s.pts:0;
    var more=Math.max(b.min,sent+Math.ceil(left/r/b.step-1e-9)*b.step)-bal;
    if(!out.of||out.of==='miles'||more<out.short)out={short:more,of:b.id};
  });
  return out;
}

function seatsOk(f,o,n){var s=o.seats||f.seats;return !s||s>=n;}
function byCost(a,b){
  if(a.ok!==b.ok)return a.ok?-1:1;
  if(!a.ok)return a.reach!==b.reach?(a.reach?-1:1):a.short-b.short||a.cost-b.cost;
  /* listed taxes before unconfirmed ones */
  if(usd(a)!==usd(b))return usd(a)?-1:1;
  /* same cost: spend from the bank that has more left afterwards */
  var l=function(w){return w.sends.length?Math.min.apply(null,w.sends.map(function(s){return s.left;})):1e12;};
  return Math.abs(a.cost-b.cost)>.5?a.cost-b.cost:l(b)-l(a);
}
function isEmpty(acct){
  var sum=function(o){return Object.keys(o).reduce(function(s,k){return s+(o[k]||0);},0);};
  return !sum(acct.points)&&!sum(acct.miles);
}

/* verdict: points | cash | short | setup | seats */
function plan(f,n,acct){
  var opts=f.opts.filter(function(o){return seatsOk(f,o,n);});
  var byMiles=(opts.length?opts:f.opts).slice().sort(function(a,b){return a.miles-b.miles;}),cheapest=byMiles[0];
  var c=worth(acct),out={f:f,n:n,cents:c,cheapest:cheapest,cash:f.cash==null?null:f.cash*n,ways:[],best:null};
  if(!opts.length){out.verdict='seats';return out;}
  opts.forEach(function(o){out.ways=out.ways.concat(waysFor(f,o,n,acct));});
  out.ways.sort(byCost);
  var top=out.ways[0];
  /* nothing to pay with yet: the seat to book is the cheapest one whose taxes are listed, if there is one */
  if(isEmpty(acct)&&!acct.spent){out.cheapest=byMiles.filter(usd)[0]||cheapest;out.verdict='setup';return out;}
  out.best=top;
  if(top.ok){out.verdict=out.cash!=null&&out.cash<top.cost?'cash':'points';return out;}
  /* not enough points, but points would be a poor deal anyway */
  var min=opts.map(function(o){return (usd(o)?o.taxes*n:0)+o.miles*n*c/100;}).sort(function(a,b){return a-b;})[0];
  out.verdict=out.cash!=null&&out.cash<min?'cash':'short';
  /* would one more card free up points that are stuck? */
  D.BANKS.forEach(function(b){
    if(out.unlock||!(acct.points[b.id]>0)||level(acct,b.id)==='full')return;
    if(opts.some(function(o){return waysFor(f,o,n,acct,b.id).some(function(w){return w.ok;});}))out.unlock=b.id;
  });
  return out;
}

/* lowest is best: something you can book beats something you can't, and among those, listed taxes beat unconfirmed ones */
function rank(p){
  var base={points:0,cash:0,setup:0,short:1e7,seats:1e9}[p.verdict]+(unsure(p)?1e6:0);
  if(p.verdict==='cash')return base+p.cash;
  if(p.verdict==='points')return base+p.best.cost;
  if(p.verdict==='short')return base+(p.best.reach?p.best.short*100:5e8)+p.cheapest.miles/1e3;
  var o=p.cheapest;return base+(usd(o)?o.taxes*p.n:0)+o.miles*p.n*(p.cents||POINT_CENTS)/100;
}

/* what is left in the account after paying for a flight one way. Miles sent beyond the price stay in that airline's account. */
function after(acct,w){
  var points=Object.assign({},acct.points),miles=Object.assign({},acct.miles),got=w.own;
  w.sends.forEach(function(s){points[s.bank]-=s.pts;got+=s.got;});
  miles[w.pid]=(miles[w.pid]||0)-w.own+Math.max(0,got-w.miles);
  return {cards:acct.cards,points:points,miles:miles,spent:true,cents:worth(acct)};
}

/* two flights paid from one account, such as out and back. The second only gets what the first leaves, so nothing is counted twice.
   verdict: both | one | none | setup | seats */
function pair(a,b,n,acct){
  var f=[a,b],alone=[plan(a,n,acct),plan(b,n,acct)];
  function covered(p){return p.verdict==='points'||p.verdict==='cash';}
  function leg(p){return {p:p,way:p.verdict==='points'?p.best:null,covered:covered(p)};}
  function cost(p,w){return w?w.cost:p.cash;}
  if(alone.some(function(p){return p.verdict==='seats';}))return {verdict:'seats',legs:alone.map(leg)};
  if(alone[0].verdict==='setup')return {verdict:'setup',legs:alone.map(leg)};
  var best=null,floor=alone.every(covered)?alone.reduce(function(s,p){return s+cost(p,leg(p).way);},0):-1;
  function ok(w){return w.ok;}
  /* flights of the pair paid with taxes that aren't listed: fewer is better, whatever they cost */
  function unlisted(w){return w&&!usd(w)?1:0;}
  var least=alone.reduce(function(s,p){return s+unlisted(leg(p).way);},0);
  /* miles left over from the first transfer, used by the second, were already counted when they were sent */
  function reused(w0,w1){
    if(!w0||!w1||w0.pid!==w1.pid)return 0;
    return Math.max(0,w1.own-Math.max(0,(acct.miles[w1.pid]||0)-w0.own))*worth(acct)/100;
  }
  /* the outbound is paid this way (null: cash), then the return from what is left, so balances always read in that order */
  function consider(p,w){
    if(best&&best.unlisted<=least&&best.cost<=floor+.5)return;
    var q=plan(b,n,w?after(acct,w):acct);
    if(!covered(q))return;
    var total=cost(p,w)+cost(q,leg(q).way)-reused(w,leg(q).way),count=unlisted(w)+unlisted(leg(q).way);
    if(best&&(count>best.unlisted||(count===best.unlisted&&total>=best.cost-.5)))return;
    best={cost:total,unlisted:count,legs:[leg(w&&w!==p.best?Object.assign({},p,{best:w,verdict:'points'}):p),leg(q)]};
  }
  /* what is left, counted from the start, for a way that was worked out with something set aside */
  function fromStart(w){
    return Object.assign({},w,{ownLeft:w.sends.length?0:(acct.miles[w.pid]||0)-w.own,sends:w.sends.map(function(s){return Object.assign({},s,{left:acct.points[s.bank]-s.pts});})});
  }
  /* try each way of paying the outbound, and keep the best pair that works */
  if(covered(alone[0]))(alone[0].verdict==='cash'?[null]:alone[0].ways.filter(ok)).forEach(function(w){consider(alone[0],w);});
  /* some pairs only work if the outbound leaves the return the bank it needs: set aside each way of paying the return, and pay the outbound from the rest */
  if(alone[1].verdict==='points')alone[1].ways.filter(ok).forEach(function(w){
    var rest=after(acct,w);rest.miles[w.pid]=(acct.miles[w.pid]||0)-w.own; /* its transfer hasn't happened yet */
    var p=plan(a,n,rest);
    if(covered(p))consider(p,p.verdict==='points'?fromStart(p.best):null);
  });
  if(best)return {verdict:'both',legs:best.legs};
  var second=alone[0].verdict==='points'?plan(b,n,after(acct,alone[0].best)):alone[1],legs=[leg(alone[0]),leg(second)];
  return {verdict:legs[0].covered||legs[1].covered?'one':'none',legs:legs};
}

/* the price of several flights together, for everyone traveling. unknown: how many have no taxes listed */
function totals(legs){
  var t={miles:0,taxes:0,unknown:0,approx:false,cash:0};
  legs.forEach(function(l){
    if(l.p.verdict==='cash'){t.cash+=l.p.cash;return;}
    var w=l.way,c=l.p.cheapest,n=l.p.n,tax=w?w.taxes:c.taxes==null?null:c.taxes*n;
    t.miles+=w?w.miles:c.miles*n;
    if(tax==null)t.unknown++;else t.taxes+=tax;
    t.taxes+=w?w.fees:0;t.approx=t.approx||!!(w?w.approx:c.approx);
  });
  return t;
}

/* ---------- Two travelers, two wallets in one account ----------
   a: the account's own wallet, b: the second traveler's (their points, cards and miles, typed by hand). Both seats are paid one of three ways:
   a pays both, b pays both, or one seat each (two bookings). Each wallet only ever pays from its own balances, so nothing is counted twice,
   and one seat each from the same offer needs that offer to have 2 seats. Listed taxes first, then the lowest cost, as everywhere else.
   verdict: ok | cash (a typed cash price beats every way) | none */
function duo(f,a,b){
  var c=worth(a),bb={cards:b.cards||[],points:b.points||{},miles:b.miles||{},cents:c},list=[];
  function add(how,ways){list.push({how:how,ways:ways,cost:ways.reduce(function(s,w){return s+w.cost;},0),unlisted:ways.filter(function(w){return !usd(w);}).length});}
  [[a,'a'],[bb,'b']].forEach(function(x){var p=plan(f,2,x[0]);if(p.best&&p.best.ok)add(x[1],[p.best]);});
  /* one seat each: every way the first wallet can pay one seat, with every way the second can pay the other */
  function one(acct){
    var l=[];
    f.opts.forEach(function(o,i){if(seatsOk(f,o,1))waysFor(f,o,1,acct).forEach(function(w){if(w.ok)l.push({w:w,i:i});});});
    return l;
  }
  var wa=one(a),wb=one(bb),split=null;
  wa.forEach(function(x){wb.forEach(function(y){
    if(x.i===y.i&&!seatsOk(f,f.opts[x.i],2))return;
    var u=(usd(x.w)?0:1)+(usd(y.w)?0:1),cost=x.w.cost+y.w.cost;
    if(!split||u<split.u||(u===split.u&&cost<split.cost-.001))split={u:u,cost:cost,ways:[x.w,y.w]};
  });});
  if(split)add('split',split.ways);
  list.sort(function(x,y){return x.unlisted-y.unlisted||(Math.abs(x.cost-y.cost)>.5?x.cost-y.cost:0);});
  var cash=f.cash==null?null:f.cash*2;
  return {verdict:!list.length?'none':cash!=null&&cash<list[0].cost?'cash':'ok',best:list[0]||null,list:list,cash:cash};
}

/* ---------- Hotels: how to pay a hotel stay with bank points ---------- */
/* how many hotel points arrive per point sent from this bank, with the cards this account has: {r, card} (r 0: it can't send), or null if the bank has no route to this program.
   card is named only when the rate depends on which card it is. */
function hotelRate(bankId,prog,acct){
  var spec=(D.HOTEL[bankId]||{})[prog],b=D.BANK[bankId],best=0,card='';
  if(spec==null)return null;
  if(b.open)return {r:typeof spec==='number'?spec:0,card:''};
  b.cards.forEach(function(c){
    if(acct.cards.indexOf(c.id)<0||c.t==='none')return;
    var own=typeof spec==='object'&&spec[c.id]!=null,r=typeof spec==='number'?spec:own?spec[c.id]:spec[c.t]||0;
    if(r>best){best=r;card=own?c.n:'';}
  });
  return {r:best,card:card};
}
/* the best rate any card could get, for someone who hasn't added cards yet */
function hotelBest(bankId,prog){
  var spec=D.HOTEL[bankId][prog];
  return typeof spec==='number'?spec:Math.max.apply(null,Object.keys(spec).map(function(k){return spec[k];}));
}
/* every bank this account could send from to pay `pts` hotel points at a program: ways (best first) and no (banks that don't send to it).
   Someone with no points or cards saved yet sees every route, with nothing about what they have. */
function hotelWays(prog,pts,acct){
  var any=D.BANKS.some(function(b){return (acct.points[b.id]||0)>0||b.cards.some(function(c){return acct.cards.indexOf(c.id)>=0;});}),ways=[],no=[];
  D.BANKS.forEach(function(b){
    var have=acct.points[b.id]||0;
    if(any&&!have&&!b.cards.some(function(c){return acct.cards.indexOf(c.id)>=0;}))return;
    var h=hotelRate(b.id,prog,acct),x=hotelBonus(b.id,prog);
    if(!h){no.push(b.id);return;}
    var w={bank:b.id,have:have,card:h.card,note:D.HOTELNOTE[b.id+'|'+prog]||'',r:h.r*(x?1+x.extra:1),bonus:x,send:0,ok:null,short:0,why:''};
    if(!any){w.r=hotelBest(b.id,prog)*(x?1+x.extra:1);w.card='';w.send=toSend(b.id,pts,w.r);}
    else if(!h.r){w.why='card';}
    else{w.send=toSend(b.id,pts,w.r);w.ok=sendable(b.id,have)>=w.send;w.short=w.ok?0:w.send-have;}
    ways.push(w);
  });
  ways.sort(function(a,b){
    var ra=a.why?2:a.ok===false?1:0,rb=b.why?2:b.ok===false?1:0;
    return ra-rb||(ra===1?a.short-b.short:a.send-b.send);
  });
  return {ways:ways,no:no};
}

/* ---------- How fresh the facts are ---------- */
/* one block of facts on a day: days since it was last checked, and whether that is past what the app trusts */
function fact(key,day){
  var f=D.FACTS[key],on=day||today(),age=Math.round((Date.parse(on+'T12:00:00')-Date.parse(f.on+'T12:00:00'))/864e5);
  return {key:key,n:f.n,on:f.on,days:f.days,src:f.src,holds:f.holds,age:age,stale:age>f.days};
}
function facts(day){return Object.keys(D.FACTS).map(function(k){return fact(k,day);});}

var api={POINT_CENTS:POINT_CENTS,worth:worth,duo:duo,level:level,rate:rate,bonus:bonus,hotelBonus:hotelBonus,plan:plan,rank:rank,unsure:unsure,isEmpty:isEmpty,seatsOk:seatsOk,after:after,pair:pair,totals:totals,hotelWays:hotelWays,fact:fact,facts:facts};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PointsHoggerPlanner=api;
})(this);
